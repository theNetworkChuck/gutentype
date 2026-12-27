import { getPageData } from "@keybr/pages-shared";
import { useEffect, useSyncExternalStore } from "react";
import {
  type DailyState,
  type DayRecord,
  type LocalDays,
} from "../daily/contract.ts";
import { defaultGoal, isGoal } from "../daily/daily-goal.ts";
import { localDate } from "../daily/dates.ts";
import { isDayRecord, maxDayRecords } from "../daily/day-records.ts";
import { IdbDays } from "../daily/local.ts";
import { type Agreement, daysAgreement } from "./agreement.ts";
import { HttpDays, type RemoteDays } from "./remote.ts";

/** What the pages show: hand it to `GoalBar`, or its `days` and `goal` to `streak`. */
export type DaysView = {
  /** Minutes a day, 0 when switched off, null until it is known. */
  readonly goal: number | null;
  readonly days: readonly DayRecord[];
  /** True until this browser's records are read; show no number before that. */
  readonly pending: boolean;
  /** Signed in, and this person has not yet agreed to the sentence that names days: nothing is sent until they do. */
  readonly unasked: boolean;
  /** This browser refuses to store anything: the days shown last until the page is left. */
  readonly temporary: boolean;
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
 * the sentence that names days, the account's. The browser's copy belongs to the person signed in, or to nobody; the
 * local store hands days typed signed out to the first account that signs in, keeps an account's days unseen when its
 * session runs out, and erases them on `leave` or when someone else signs in. A
 * failing network is quiet and the next `sync` makes up for it.
 */
export class DaysStore {
  readonly #local: LocalDays;
  readonly #remote: RemoteDays;
  readonly #agreement: Agreement;
  readonly #account: () => DaysAccount | null;
  readonly #sendEveryMs: number;
  readonly #listeners = new Set<() => void>();
  /** What the account is known to hold: only what differs from it is sent. */
  #theirs = new Map<string, DayRecord>();
  #view: DaysView = {
    goal: null,
    days: [],
    pending: true,
    unasked: false,
    temporary: false,
  };
  #bound: { readonly id: string | null; readonly done: Promise<void> } | null =
    null;
  #left = false;
  #unsubscribe: (() => void) | null = null;
  #loaded: Promise<void> | null = null;
  #syncing: Promise<void> | null = null;
  #timer: ReturnType<typeof setTimeout> | null = null;
  #refresh: ReturnType<typeof setTimeout> | null = null;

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
      // Another tab, local midnight, and both days of a lesson typed across it.
      this.#unsubscribe = this.#local.subscribe(() => {
        // Every keystroke of Read says so, and `add` has shown its own day already: read them all now and then.
        this.#refresh ??= setTimeout(
          () => {
            this.#refresh = null;
            void this.#read().then(() => {
              this.#sendSoon();
            });
          },
          Math.min(250, this.#sendEveryMs),
        );
      });
      await this.#bind();
      await this.sync();
    })());
  }

  /**
   * Adds typing time in milliseconds. Learn: `add(result.time, result.timeStamp)`, only for a new result. Read: one gap
   * from `createReadTimer`. Time typed before the goal is known counts once `setGoal` is called.
   */
  async add(elapsedMs: number, endedAtMs?: number): Promise<DayRecord | null> {
    await this.#bind();
    const day = await this.#local.add(elapsedMs, endedAtMs);
    this.#changed(day);
    return day;
  }

  /** The daily goal of Keybr's settings: call it when they are loaded and whenever the person changes it. */
  async setGoal(goal: number): Promise<void> {
    await this.#bind(); // The page's own copy of the account's goal is older than this one.
    const day = await this.#local.setGoal(goal);
    this.#set({ goal });
    this.#changed(day);
  }

  /** The person read the sentence that names days and agreed. */
  async agree(): Promise<void> {
    const account = this.#who();
    if (account == null) return;
    this.#agreement.give(account.id);
    this.#set({ unasked: false });
    await this.#syncing; // One that began before the answer may have sent nothing.
    await this.sync();
  }

  /** Signed in only: takes the account's records, and sends what the account does not have yet. */
  sync(): Promise<void> {
    return (this.#syncing ??= this.#sync().finally(() => {
      this.#syncing = null;
    }));
  }

  /** Sends new minutes now, from what is on the page: a page being left has no time to read storage. */
  async flush(): Promise<void> {
    this.#stopTimer();
    await this.#send();
  }

  /**
   * Await this before signing out or after deleting the account: the person's days leave this browser. Signing out
   * sends the last minutes first and does not wait long for it.
   */
  async leave({ send }: { readonly send: boolean }): Promise<void> {
    if (send) {
      let timer;
      await Promise.race([
        this.flush(),
        new Promise((resolve) => {
          timer = setTimeout(resolve, 2000);
        }),
      ]);
      clearTimeout(timer);
    }
    await this.#bind(); // The local store erases the days of the person it is bound to.
    this.#stopTimer();
    this.#left = true;
    this.#theirs = new Map();
    this.#bound = {
      id: null,
      done: this.#local.signOut().then((state) => {
        this.#show(state);
      }),
    };
    await this.#bound.done;
  }

  /** Stops listening and waiting. The page's own store lives as long as the page; a test closes the ones it makes. */
  close(): void {
    this.#unsubscribe?.();
    this.#unsubscribe = null;
    this.#stopTimer();
    if (this.#refresh != null) clearTimeout(this.#refresh);
    this.#refresh = null;
  }

  #who(): DaysAccount | null {
    return this.#left ? null : this.#account();
  }

  /** Tells the local store whose days these are. Everything that reads or writes it waits for this. */
  #bind(): Promise<void> {
    const account = this.#who();
    const id = account?.id ?? null;
    if (this.#bound == null || this.#bound.id !== id) {
      this.#bound = {
        id,
        done: this.#local.setOwner(id, account?.goal).then((state) => {
          this.#show(state);
        }),
      };
    }
    return this.#bound.done;
  }

  async #sync(): Promise<void> {
    await this.#bind();
    const account = this.#who();
    if (account == null) return;
    const theirs = await this.#remote.get();
    if (theirs == null || this.#who()?.id !== account.id) return;
    if (theirs.length > 0) this.#agreement.give(account.id);
    this.#theirs = new Map(theirs.map((day) => [day.date, day]));
    await this.#local.put(theirs, account.id);
    await this.#read();
    this.#set({ unasked: !this.#agreement.has(account.id) });
    await this.#send();
  }

  /** The one place a day record leaves the browser. */
  async #send(): Promise<void> {
    const account = this.#who();
    if (account == null || !this.#agreement.has(account.id)) return;
    const today = localDate();
    // One row out of bounds and the server refuses them all. A day typed with the goal switched off stays here, and
    // one dated ahead (a flight west, a clock that was wrong) waits for its date.
    const days = this.#view.days.filter(
      (day) =>
        !same(day, this.#theirs.get(day.date)) && isDayRecord(day, today),
    );
    for (let i = 0; i < days.length; i += maxDayRecords) {
      const part = days.slice(i, i + maxDayRecords);
      if (!(await this.#remote.put(part))) return;
      if (this.#who()?.id !== account.id) return;
      for (const day of part) this.#theirs.set(day.date, day);
    }
  }

  async #read(): Promise<void> {
    await this.#bind();
    this.#show(await this.#local.read());
  }

  #show({ goal, days, temporary }: DailyState): void {
    this.#set({ goal, days, temporary, pending: false });
  }

  #changed(day: DayRecord | null): void {
    if (day == null) return;
    this.#set({
      days: [...this.#view.days.filter(({ date }) => date !== day.date), day],
    });
    this.#sendSoon();
  }

  #sendSoon(): void {
    if (this.#who() == null) return;
    this.#timer ??= setTimeout(() => {
      this.#timer = null;
      // Read first: when another tab has signed in as someone else, nothing is left here to send.
      void this.#read().then(() => this.#send());
    }, this.#sendEveryMs);
  }

  #stopTimer(): void {
    if (this.#timer != null) {
      clearTimeout(this.#timer);
      this.#timer = null;
    }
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
