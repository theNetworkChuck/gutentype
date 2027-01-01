import { getPageData } from "@keybr/pages-shared";
import { useEffect, useSyncExternalStore } from "react";
import { letGo } from "../daily/changes.ts";
import {
  type DailyState,
  type DayRecord,
  type LocalDate,
  type LocalDays,
} from "../daily/contract.ts";
import { defaultGoal, isGoal, verseGoal } from "../daily/daily-goal.ts";
import { localDate } from "../daily/dates.ts";
import {
  firstDailyDate,
  isDayRecord,
  maxDayRecords,
  mergeDayRecords,
} from "../daily/day-records.ts";
import { IdbDays } from "../daily/local.ts";
import {
  type Agreement,
  daysAgreement,
  type SignedInAccount,
} from "./agreement.ts";
import { browserErasures, type Erasures } from "./erasures.ts";
import { HttpDays, type RemoteDays, type RemoteRead } from "./remote.ts";

export type VersesOfDay = { readonly date: LocalDate; readonly count: number };

/** What the pages show: hand it to `GoalBar`, or its `days` and `goal` to `streak`. */
export type DaysView = {
  /** Minutes a day, 0 when switched off, null until it is known. */
  readonly goal: number | null;
  readonly days: readonly DayRecord[];
  /** Different verses finished in Read on one day, as `useVersesToday` counted them. */
  readonly verses?: VersesOfDay;
  /** True until this browser's records are read; show no number before that. */
  readonly pending: boolean;
  /**
   * True: signed in, and this person has not yet agreed to the sentence that names days, so nothing is sent until they
   * do. Null: that is not known, because the server has not answered (yet). Never say then that days are kept.
   */
  readonly unasked: boolean | null;
  /**
   * This browser is no longer signed in as the person the page was loaded for: another tab signed in or out, or the
   * session ran out. The goal and the days shown are those of whoever it is now; what the page itself says about its
   * person is out of date.
   */
  readonly moved: boolean;
  /** This browser refuses to store anything: the days shown last until the page is left. */
  readonly temporary: boolean;
};

/** The signed-in person. `goal` is the account's daily goal in minutes, null when it has no settings yet. */
export type DaysAccount = SignedInAccount & { readonly goal: number | null };

/**
 * What `leave` did. "left": the days are out of this browser. "erase again": they are not, because it did not let us
 * remove them; it is tried again when a page is next loaded, before any day is shown. Otherwise nothing was erased:
 * "unsent" and "unsent today": the account does not have days typed here, today's among them or not; "unsure": there
 * are days here and the server did not say whether the account has them; "moved": see `DaysView`.
 */
export type Leaving =
  "left" | "erase again" | "unsent" | "unsent today" | "unsure" | "moved";

export type DaysStoreOptions = {
  readonly local?: LocalDays;
  readonly remote?: RemoteDays;
  readonly agreement?: Agreement;
  readonly erasures?: Erasures;
  readonly account?: () => DaysAccount | null;
  /** Typing adds minutes many times a second; the account hears of them at most this often. */
  readonly sendEveryMs?: number;
  /** How often an open page asks for what other browsers sent. It also asks whenever it is looked at again. */
  readonly syncEveryMs?: number;
  /** How long `leave`, and a page whose person may have signed out since, wait for the server. */
  readonly leaveWithinMs?: number;
  /** The page was not fetched now: the browser had kept it. */
  readonly kept?: () => boolean;
};

/** Back, Forward and a tab opened again draw a page from the browser's own copy, whoever is signed in by now. */
function pageWasKept(): boolean {
  const [page] = (globalThis.performance?.getEntriesByType?.("navigation") ??
    []) as PerformanceNavigationTiming[];
  return (
    page != null && (page.type === "back_forward" || page.transferSize === 0)
  );
}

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
  return {
    id: page.user.id,
    email: page.user.email,
    google: page.user.externalId.some(({ provider }) => provider === "google"),
    goal: page.settings != null ? goalOfSettings(page.settings) : null,
  };
}

/** From the settings as Keybr keeps them. */
export function goalOfSettings(settings: unknown): number {
  const goal = (settings as Record<string, unknown> | null)?.[
    "lesson.dailyGoal"
  ];
  return isGoal(goal) ? goal : defaultGoal;
}

const same = (a: DayRecord, b: DayRecord | undefined): boolean =>
  b != null && a.minutes === b.minutes && a.goal === b.goal && a.met === b.met;

/**
 * The day records and the goal: this browser's copy, and, only while signed in and only once the person has agreed to
 * the sentence that names days, the account's. The browser's copy belongs to the person signed in, or to nobody; the
 * local store hands days typed signed out to the first account that signs in, keeps an account's days unseen when its
 * session runs out, and erases them on `leave` or when someone else signs in. A
 * failing network is quiet and the next `sync` makes up for it.
 *
 * A page can stay open while another tab signs in or out. The browser's copy then belongs to someone else, and this
 * store goes over to them: typing here counts for whoever the browser is signed in as. Every request names that
 * account, and when the server says that it is not the one signed in, the page goes on as a guest.
 */
export class DaysStore {
  readonly #local: LocalDays;
  readonly #remote: RemoteDays;
  readonly #agreement: Agreement;
  readonly #erasures: Erasures;
  readonly #account: () => DaysAccount | null;
  readonly #sendEveryMs: number;
  readonly #syncEveryMs: number;
  readonly #leaveWithinMs: number;
  readonly #kept: () => boolean;
  readonly #listeners = new Set<() => void>();
  /** What the account is known to hold: only what adds to it is sent. */
  #theirs = new Map<string, DayRecord>();
  /** The account whose records the server has given to this page. */
  #answered: string | null = null;
  #view: DaysView = {
    goal: null,
    days: [],
    pending: true,
    unasked: null,
    moved: false,
    temporary: false,
  };
  #bound: { readonly id: string | null; readonly done: Promise<void> } | null =
    null;
  #reached: LocalDate | null = null;
  #left = false;
  /** Whose records this browser holds since another tab signed in or out; undefined while they are the page's own. */
  #followed: DaysAccount | null | undefined;
  /** The server did not say whether the page's person is still signed in, and nothing was bound. */
  #unsure = false;
  /** The records that came with the answer to that, and whose they are: the browser's rows can change hands first. */
  #given: { readonly id: string; readonly days: readonly DayRecord[] } | null =
    null;
  /** Noted as not erased yet, and gone as soon as storage works again. */
  #erasing: readonly string[] = [];
  #poll: ReturnType<typeof setInterval> | null = null;
  #unsubscribe: (() => void) | null = null;
  #loaded: Promise<void> | null = null;
  #syncing: Promise<void> | null = null;
  #timer: ReturnType<typeof setTimeout> | null = null;
  #refresh: ReturnType<typeof setTimeout> | null = null;

  constructor({
    local = new IdbDays(),
    remote = new HttpDays(),
    agreement = daysAgreement,
    erasures = browserErasures(),
    account = accountOfPage,
    sendEveryMs = 15_000,
    syncEveryMs = 5 * 60_000,
    leaveWithinMs = 5000,
    kept = pageWasKept,
  }: DaysStoreOptions = {}) {
    this.#local = local;
    this.#remote = remote;
    this.#agreement = agreement;
    this.#erasures = erasures;
    this.#account = account;
    this.#sendEveryMs = sendEveryMs;
    this.#syncEveryMs = syncEveryMs;
    this.#leaveWithinMs = leaveWithinMs;
    this.#kept = kept;
  }

  view = (): DaysView => this.#view;

  /**
   * The day whose goal was met by typing on this page, until `seen`: the one goal notice shows for it. Never for a day
   * that came met from another tab, from the account or from a lower goal, nor after a reload.
   */
  reached = (): LocalDate | null => this.#reached;

  /** The page that showed the notice was left. */
  seen = (): void => {
    this.#reached = null;
  };

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  /**
   * Reads this browser's records, then merges the account's. Once a page, however many parts ask: call it as the page
   * loads (`useDays` does), while the person the page was made for is still the one signed in.
   */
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
      this.#poll = setInterval(this.#look, this.#syncEveryMs);
      letGo(this.#poll);
      globalThis.window?.addEventListener("focus", this.#look);
      globalThis.document?.addEventListener("visibilitychange", this.#look);
      await this.#bind();
      await this.sync();
    })());
  }

  /**
   * Adds typing time in milliseconds. Learn: `add(result.time, result.timeStamp)`, only for a new result. Read: one gap
   * from `createReadTimer`. Time typed before the goal is known counts once `setGoal` is called.
   */
  async add(elapsedMs: number, endedAtMs?: number): Promise<DayRecord | null> {
    const at = endedAtMs ?? Date.now();
    const reached = ({ date }: DayRecord) => {
      this.#reached = date;
    };
    await this.#bind();
    let owner = this.#bound;
    let day = await this.#local.add(elapsedMs, at, reached);
    while (day == null && elapsedMs > 0) {
      // Nothing was counted: the records are someone else's since another tab signed in or out.
      await this.#read();
      if (this.#bound === owner) break;
      owner = this.#bound;
      day = await this.#local.add(elapsedMs, at, reached);
    }
    this.#changed(day);
    return day;
  }

  /** The daily goal of Keybr's settings: call it when they are loaded and whenever the person changes it. */
  async setGoal(goal: number): Promise<void> {
    await this.#read(); // Binds first: the page's own copy of the account's goal is older than this one.
    if (this.#view.moved) return; // The page's settings are not those of whoever the days belong to now.
    const day = await this.#local.setGoal(goal);
    this.#set({ goal });
    this.#changed(day);
    await this.#meet(false); // The verses can be counted before the goal is known.
  }

  /** Verses finished in Read today, each once. The fifth makes the day count (ISC-213). */
  async setVerses(verses: VersesOfDay): Promise<void> {
    const before = this.#view.verses;
    if (before?.date === verses.date && before.count === verses.count) return;
    this.#set({ verses });
    // One more than before is a verse typed just now. A page that opens, or hears from the account, jumps.
    await this.#meet(
      before?.date === verses.date && before.count === verses.count - 1,
    );
  }

  async #meet(typed: boolean): Promise<void> {
    const met = () =>
      this.#view.verses?.date === localDate() &&
      this.#view.verses.count >= verseGoal;
    if (!met()) return;
    await this.#bind();
    // The verses are the page's person's. Once the days are someone else's they say nothing about them.
    if (this.#view.moved || this.#view.pending || !met()) return;
    const { date } = this.#view.verses!;
    if (this.#view.days.some((day) => day.date === date && day.met)) return;
    this.#changed(
      await this.#local.meet((day) => {
        if (typed) this.#reached = day.date;
      }),
    );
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

  /**
   * Sends new minutes now. Whose they are and what they are is read first: another tab may have changed both. When a
   * page being left has no time for that, they are in this browser and the next page sends them.
   */
  async flush(): Promise<void> {
    if (this.#bound == null) return; // No part of this page has asked for days.
    this.#stopTimer();
    await this.#read();
    await this.#send();
  }

  /**
   * Await this before signing out (`send`) or after deleting the account: the person's days leave this browser. Before
   * a sign-out the days are sent, and unless the account has them all nothing is erased and the answer says why; ask
   * the person, and pass `anyway` when they choose to go.
   */
  async leave({
    send,
    anyway = false,
  }: {
    readonly send: boolean;
    readonly anyway?: boolean;
  }): Promise<Leaving> {
    await this.#bind();
    if (send) {
      const stay = await this.#unsettled();
      if (stay === "moved" || (stay != null && !anyway)) return stay;
    }
    this.#stopTimer();
    this.#left = true;
    this.#theirs = new Map();
    const id = this.#account()?.id;
    if (id == null) return "left";
    this.#erasures.add(id);
    const erase = this.#local.erase(id, () =>
      this.#erasures.list().includes(id),
    );
    this.#bound = { id: null, done: erase.then(() => {}) };
    const erased = await erase;
    // Crossed off once storage works: until then what this page could not save would come back with it.
    this.#erasing = [id];
    this.#show(await this.#local.read());
    return erased ? "left" : "erase again";
  }

  /** Sends what there is, and says what stands in the way of erasing it. */
  async #unsettled(): Promise<Leaving | null> {
    let timer;
    await Promise.race([
      // One that began before the last minutes were typed may not have sent them.
      Promise.resolve(this.#syncing).then(() => this.sync()),
      new Promise((resolve) => {
        timer = setTimeout(resolve, this.#leaveWithinMs);
      }),
    ]);
    clearTimeout(timer);
    await this.#read();
    if (this.#view.moved) return "moved";
    const { on, off } = await this.#local.apart();
    // Also a day whose goal was never known, which the account does not take. Not one dated before the launch.
    const unsent = on.filter(
      (day) => day.date >= firstDailyDate && this.#adds(day),
    );
    if (this.#who() == null) return null;
    const today = localDate();
    // Time typed with the goal switched off is never sent, so no answer of the server's is needed to know that.
    if (off.some(({ date }) => date === today)) return "unsent today";
    if (unsent.length === 0) return off.length > 0 ? "unsent" : null;
    if (this.#answered !== this.#who()?.id) return "unsure";
    return unsent.some(({ date }) => date === today)
      ? "unsent today"
      : "unsent";
  }

  /** Stops listening and waiting. The page's own store lives as long as the page; a test closes the ones it makes. */
  close(): void {
    this.#unsubscribe?.();
    this.#unsubscribe = null;
    this.#stopTimer();
    if (this.#refresh != null) clearTimeout(this.#refresh);
    this.#refresh = null;
    if (this.#poll != null) clearInterval(this.#poll);
    globalThis.window?.removeEventListener("focus", this.#look);
    globalThis.document?.removeEventListener("visibilitychange", this.#look);
  }

  /** Looked at again, or open for a while: other browsers may have sent days. Out of sight: the last minutes go. */
  #look = (): void => {
    if (globalThis.document?.visibilityState === "hidden") void this.flush();
    else void this.sync();
  };

  #who(): DaysAccount | null {
    if (this.#left) return null;
    return this.#followed === undefined ? this.#account() : this.#followed;
  }

  /** Tells the local store whose days these are. Everything that reads or writes it waits for this. */
  #bind(): Promise<void> {
    const account = this.#who();
    const id = account?.id ?? null;
    if (this.#bound == null || this.#bound.id !== id) {
      this.#erasing = this.#erasures.list();
      this.#bound = {
        id,
        done: account == null ? this.#claim(null) : this.#arrive(account),
      };
    }
    return this.#bound.done;
  }

  async #claim(account: DaysAccount | null): Promise<void> {
    this.#agreement.arrived(account);
    this.#show(
      await this.#local.setOwner(
        account?.id ?? null,
        account?.goal,
        this.#erasing,
      ),
    );
  }

  /**
   * The page says it was made for this account, but it can be one that the browser kept from before its person signed
   * out. So the server is asked before any day changes hands. When it says no, nothing does: the page goes on as whoever
   * the days belong to, and `moved` says that it is out of date. Without an answer a page fresh from the server is
   * believed, unless another account's days would go.
   */
  async #arrive(account: DaysAccount): Promise<void> {
    const change = await this.#local.binding(account.id);
    if (change === "nothing" && !this.#erasing.includes(account.id)) {
      return await this.#claim(account);
    }
    const theirs = await this.#session(account.id);
    if (Array.isArray(theirs)) {
      this.#given = { id: account.id, days: theirs };
      return await this.#claim(account);
    }
    if (theirs == null && change !== "erases" && !this.#kept()) {
      return await this.#claim(account);
    }
    this.#unsure = theirs == null;
    for (const id of this.#erasing) {
      await this.#local.erase(id, () => this.#erasures.list().includes(id));
    }
    const state = await this.#local.follow();
    const { owner } = state;
    this.#followed = owner == null ? null : { id: owner, goal: null };
    this.#bound = { id: owner, done: Promise.resolve() };
    this.#show(state);
  }

  /** What the server says of this account, without keeping the page waiting for long. */
  async #session(id: string): Promise<RemoteRead> {
    let timer;
    const answer = await Promise.race([
      this.#remote.get(id),
      new Promise<null>((resolve) => {
        timer = setTimeout(resolve, this.#leaveWithinMs, null);
      }),
    ]);
    clearTimeout(timer);
    return answer;
  }

  /** The server did not say, as the page loaded, whether its person is still signed in: asks once more. */
  async #askAgain(): Promise<void> {
    const account = this.#account();
    if (!this.#unsure || this.#left || account == null) return;
    const theirs = await this.#session(account.id);
    if (theirs == null || this.#left) return;
    this.#unsure = false;
    if (Array.isArray(theirs)) {
      this.#given = { id: account.id, days: theirs };
      this.#followed = undefined;
      this.#theirs = new Map();
      this.#erasing = this.#erasures.list();
      this.#bound = { id: account.id, done: this.#claim(account) };
    }
  }

  async #sync(): Promise<void> {
    await this.#bind();
    await this.#askAgain();
    await this.#read();
    const account = this.#who();
    if (account == null) return;
    const given = this.#given;
    this.#given = null;
    const theirs =
      given?.id === account.id
        ? given.days
        : await this.#remote.get(account.id);
    if (theirs === "refused" || theirs === "signed out") {
      return await this.#read(account.id);
    }
    if (theirs == null || this.#who()?.id !== account.id) return;
    if (theirs.length > 0) this.#agreement.give(account.id);
    this.#theirs = new Map(theirs.map((day) => [day.date, day]));
    this.#answered = account.id;
    await this.#local.put(theirs, account.id);
    await this.#read();
    await this.#send();
  }

  /** Whether the account learns anything from this record. */
  #adds(day: DayRecord): boolean {
    const have = this.#theirs.get(day.date);
    return have == null || !same(mergeDayRecords([have], [day])[0], have);
  }

  /** The one place a day record leaves the browser. */
  async #send(): Promise<void> {
    const account = this.#who();
    if (account == null || !this.#agreement.has(account.id)) return;
    const today = localDate();
    const { on } = await this.#local.apart();
    if (this.#who()?.id !== account.id) return;
    // One row out of bounds and the server refuses them all. Time typed with the goal switched off stays here, and a
    // day dated ahead (a flight west, a clock that was wrong) waits for its date.
    const days = on.filter((day) => this.#adds(day) && isDayRecord(day, today));
    for (let i = 0; i < days.length; i += maxDayRecords) {
      const theirs = await this.#remote.put(
        account.id,
        days.slice(i, i + maxDayRecords),
      );
      if (theirs === "refused" || theirs === "signed out") {
        return await this.#read(account.id);
      }
      if (theirs == null || this.#who()?.id !== account.id) return;
      for (const day of theirs) this.#theirs.set(day.date, day);
      await this.#local.put(theirs, account.id);
    }
    if (days.length > 0) await this.#read();
  }

  /**
   * Shows what this browser holds now, and goes over to whoever it belongs to now. `refused` is the account the server
   * has just said is not the one signed in.
   */
  async #read(refused?: string): Promise<void> {
    await this.#bind();
    const bound = this.#bound;
    const state = await this.#local.follow(refused);
    if (this.#bound !== bound) return; // Changed meanwhile, and shown by what changed it.
    const { owner } = state;
    if (this.#left && owner != null) return; // Someone signed in elsewhere as this page was being left.
    if (owner !== (this.#who()?.id ?? null)) {
      this.#followed = owner == null ? null : { id: owner, goal: null };
      this.#bound = { id: owner, done: Promise.resolve() };
      this.#theirs = new Map();
      // What the account has is not known here yet. One under way asked for someone else's.
      void Promise.resolve(this.#syncing).then(() => this.sync());
    }
    this.#show(state);
  }

  #show({ goal, days, temporary }: DailyState): void {
    const account = this.#who();
    this.#set({
      goal,
      days,
      temporary,
      pending: false,
      unasked: this.#unasked(account),
      moved:
        !this.#left && (this.#account()?.id ?? null) !== (account?.id ?? null),
    });
    if (!temporary) {
      for (const id of this.#erasing) this.#erasures.remove(id);
      this.#erasing = [];
    }
  }

  #unasked(account: DaysAccount | null): boolean | null {
    if (account == null || this.#agreement.has(account.id)) return false;
    return this.#answered === account.id ? true : null;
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
