import { getPageData } from "@keybr/pages-shared";
import { useEffect, useSyncExternalStore } from "react";
import { type DayRecord, type LocalDays } from "../daily/contract.ts";
import { defaultGoal, isGoal } from "../daily/daily-goal.ts";
import { isDayRecord } from "../daily/day-records.ts";
import { IdbDays } from "../daily/local.ts";
import { type Agreement, daysAgreement } from "./agreement.ts";
import { latestDay, maxDaysPerPut } from "./bounds.ts";
import { HttpDays, type RemoteDays } from "./remote.ts";

/** What the pages show: hand it to `GoalBar`, or its `days` and `goal` to `streak`. */
export type DaysView = {
  readonly goal: number;
  readonly days: readonly DayRecord[];
  /** True until this browser's records are read; show no number before that. */
  readonly pending: boolean;
  /** Signed in, and this person has not yet agreed to the sentence that names days: nothing is sent until they do. */
  readonly unasked: boolean;
};

/** The signed-in person. `goal` is the account's daily goal in minutes, null when it has no settings yet. */
export type DaysAccount = { readonly id: string; readonly goal: number | null };

export type DaysStoreOptions = {
  readonly local?: LocalDays;
  readonly remote?: RemoteDays;
  readonly agreement?: Agreement;
  readonly account?: () => DaysAccount | null;
  /** Typing adds minutes many times a second; the account hears of them at most this often. */
  readonly sendEveryMs?: number;
};

/**
 * The goal is Keybr's own `lesson.dailyGoal` setting, which the account already keeps and the privacy page already
 * names among "your settings". Settings hold only what was changed, so a missing goal is the default one.
 */
export function accountOfPage(): DaysAccount | null {
  let page;
  try {
    page = getPageData();
  } catch {
    return null;
  }
  if (page?.user == null) return null;
  const settings = page.settings as Record<string, unknown> | null;
  const goal = settings?.["lesson.dailyGoal"] ?? defaultGoal;
  return {
    id: page.user.id,
    goal: settings != null && isGoal(goal) ? goal : null,
  };
}

const same = (a: DayRecord, b: DayRecord | undefined): boolean =>
  b != null && a.minutes === b.minutes && a.goal === b.goal && a.met === b.met;

/**
 * The day records and the goal: this browser's copy, and, only while signed in and only once the person has agreed to
 * the sentence that names days, the account's. The browser's copy always works; storage and the network fail quietly
 * and the next `sync` makes up for it.
 */
export class DaysStore {
  readonly #local: LocalDays;
  readonly #remote: RemoteDays;
  readonly #agreement: Agreement;
  readonly #account: () => DaysAccount | null;
  readonly #sendEveryMs: number;
  readonly #listeners = new Set<() => void>();
  /** Dates changed here and not sent yet. */
  readonly #unsent = new Set<string>();
  #view: DaysView = {
    goal: defaultGoal,
    days: [],
    pending: true,
    unasked: false,
  };
  #loaded: Promise<void> | null = null;
  #syncing: Promise<void> | null = null;
  #timer: ReturnType<typeof setTimeout> | null = null;
  /** The account's goal is as old as the page: it is taken once, and never over a goal set since. */
  #goalTaken = false;

  constructor({
    local = new IdbDays(),
    remote = new HttpDays(),
    agreement = daysAgreement,
    account = accountOfPage,
    sendEveryMs = 15_000,
  }: DaysStoreOptions = {}) {
    this.#local = local;
    this.#remote = remote;
    this.#agreement = agreement;
    this.#account = account;
    this.#sendEveryMs = sendEveryMs;
  }

  view = (): DaysView => this.#view;

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  /** Reads this browser's records, then merges the account's. Once a page, however many parts ask. */
  load(): Promise<void> {
    return (this.#loaded ??= (async () => {
      await this.#read();
      await this.sync();
    })());
  }

  /** Adds typing time in milliseconds to today: one Learn result's time, or one gap from `createReadTimer`. */
  async add(elapsedMs: number): Promise<DayRecord | null> {
    const day = await this.#local.add(elapsedMs);
    this.#changed(day);
    return day;
  }

  /** The person changed their daily goal. */
  async setGoal(goal: number): Promise<void> {
    this.#goalTaken = true;
    const day = await this.#local.setGoal(goal);
    this.#set({ goal });
    this.#changed(day);
  }

  /** The person read the sentence that names days and agreed. */
  async agree(): Promise<void> {
    const account = this.#account();
    if (account == null) return;
    this.#agreement.give(account.id);
    this.#set({ unasked: false });
    await this.#syncing; // One that began before the answer may have sent nothing.
    await this.sync();
  }

  /** Signed in only: takes the account's goal and records, and sends what the account does not have yet. */
  sync(): Promise<void> {
    return (this.#syncing ??= this.#sync()
      .catch(() => {
        // Storage failed: what was read stays on the page, and the next sync starts over.
      })
      .finally(() => {
        this.#syncing = null;
      }));
  }

  /** Sends today's new minutes now, for a page that is being left. */
  async flush(): Promise<void> {
    if (this.#timer != null) {
      clearTimeout(this.#timer);
      this.#timer = null;
    }
    const dates = new Set(this.#unsent);
    this.#unsent.clear();
    const sent = await this.#send(
      this.#view.days.filter(({ date }) => dates.has(date)),
    );
    if (!sent) {
      for (const date of dates) this.#unsent.add(date);
    }
  }

  async #sync(): Promise<void> {
    const account = this.#account();
    if (account == null) return;
    if (!this.#goalTaken && account.goal != null) {
      this.#goalTaken = true;
      if (account.goal !== (await this.#local.read()).goal) {
        await this.#local.setGoal(account.goal);
      }
      await this.#read();
    }
    const theirs = await this.#remote.get();
    if (theirs == null) return;
    if (theirs.length > 0) this.#agreement.give(account.id);
    await this.#local.put(theirs);
    await this.#read();
    const agreed = this.#agreement.has(account.id);
    this.#set({ unasked: !agreed });
    if (!agreed) return;
    const have = new Map(theirs.map((day) => [day.date, day]));
    await this.#send(
      this.#view.days.filter((day) => !same(day, have.get(day.date))),
    );
  }

  /** The one place a day record leaves the browser. */
  async #send(days: readonly DayRecord[]): Promise<boolean> {
    const account = this.#account();
    if (account == null || !this.#agreement.has(account.id)) return false;
    const latest = latestDay();
    // A day typed with the goal switched off, or under a wrong clock, stays here: the server would refuse them all.
    const inBounds = days.filter((day) => isDayRecord(day, latest));
    for (let i = 0; i < inBounds.length; i += maxDaysPerPut) {
      if (!(await this.#remote.put(inBounds.slice(i, i + maxDaysPerPut)))) {
        return false;
      }
    }
    return true;
  }

  async #read(): Promise<void> {
    try {
      const { goal, days } = await this.#local.read();
      this.#set({ goal, days, pending: false });
    } catch {
      this.#set({ pending: false });
    }
  }

  #changed(day: DayRecord | null): void {
    if (day == null) return;
    this.#set({
      days: [...this.#view.days.filter(({ date }) => date !== day.date), day],
    });
    if (this.#account() == null) return;
    this.#unsent.add(day.date);
    this.#timer ??= setTimeout(() => {
      this.#timer = null;
      void this.flush();
    }, this.#sendEveryMs);
  }

  #set(part: Partial<DaysView>): void {
    this.#view = { ...this.#view, ...part };
    for (const listener of this.#listeners) listener();
  }
}

/** The page's one store of days. */
export const daysStore = new DaysStore();

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => {
    void daysStore.flush();
  });
}

/** The day records and the goal, live: a component that uses this renders again as minutes are typed. */
export function useDays(store: DaysStore = daysStore): DaysView {
  useEffect(() => {
    void store.load();
  }, [store]);
  return useSyncExternalStore(store.subscribe, store.view, store.view);
}
