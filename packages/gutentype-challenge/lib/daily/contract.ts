/** Local calendar date (YYYY-MM-DD), independent of the current UTC offset. */
export type LocalDate = string;

/** The only four fields stored for a day. Minutes include partial minutes. */
export type DayRecord = {
  readonly date: LocalDate;
  readonly minutes: number;
  /** Whole minutes. Keep the goal actually earned on a win. Zero never syncs. */
  readonly goal: number;
  readonly met: boolean;
};

/** The goal bar's value is in [0, 1]. Hide the bar and streak when goal is zero. */
export type DailyGoal = {
  readonly goal: number;
  readonly minutes: number;
  readonly value: number;
  readonly met: boolean;
};

export type Streak = {
  readonly current: number;
  readonly longest: number;
  /** Number of distinct days met. */
  readonly total: number;
};

export type DailyState = {
  /** Keybr lesson.dailyGoal, null until known. An explicit 30 is a choice. */
  readonly goal: number | null;
  readonly days: readonly DayRecord[];
  /** Public account id, or null for signed-out typing. Never part of a wire row. */
  readonly owner: string | null;
  /** Changes are at risk on reload until the store recovers and saves them. */
  readonly temporary: boolean;
};

/**
 * Bind the session before reading or syncing. Keybr settings determine the
 * goal. Apply the resolved setting on load and changes, including the actual
 * default for a new typist. Never send an unknown goal as the default.
 */
export type LocalDays = {
  /**
   * Bind on page load or session change. Null means no account on this page:
   * use guest progress and keep any saved account hidden for its return.
   * A login claims guest days once, discarding a different account's days.
   * The account's known goal wins, otherwise keep the guest's choice.
   * An account that returns after its session ran out gets the guest minutes
   * typed since added to its own: in one browser they are never the same typing.
   * Rows of the accounts in `erase`, left by an erase that did not succeed, go
   * first, in the same transaction, so no page ever reads them.
   * Await before reading, typing or syncing.
   */
  setOwner(
    owner: string | null,
    accountGoal?: number | null,
    erase?: readonly string[],
  ): Promise<DailyState>;
  /**
   * Bind to whoever these records belong to now, after another tab has signed
   * in or out. `refused` is an account the server says is not the one signed in:
   * when the records are still its own they are hidden first, as setOwner(null)
   * does, and the page goes on as a guest with the same goal.
   */
  follow(refused?: string): Promise<DailyState>;
  /** Explicit Sign out only. Erase the bound account and enter guest mode. */
  signOut(): Promise<DailyState>;
  /**
   * As signOut, for the account named, bound, hidden or neither. False when its
   * rows on disk could not be removed. While storage does not work the page keeps
   * trying as long as it is open, each time only if `wanted` still says so: the
   * same person may have signed in again in another tab.
   */
  erase(owner: string, wanted?: () => boolean): Promise<boolean>;
  read(): Promise<DailyState>;
  /**
   * What `setOwner(owner)` would change here. "nothing": they are the owner's
   * already. "claims": days typed signed out or hidden, or none at all, become
   * the owner's. "erases": another account's days go.
   */
  binding(owner: string): Promise<"nothing" | "claims" | "erases">;
  /**
   * The rows as they are kept, not as the bar shows them: time typed with the
   * goal on, which can be sent, apart from time typed with it switched off.
   */
  apart(): Promise<{
    readonly on: readonly DayRecord[];
    readonly off: readonly DayRecord[];
  }>;
  /**
   * Learn: add(result.time, result.timeStamp). Read: add(gapMs).
   * End is epoch ms, default now. Split at local midnight and return the
   * last credited day. The change listener receives every affected date.
   * `reached` is called when this time, and nothing before it in any tab, takes
   * a day to its goal.
   */
  add(
    elapsedMs: number,
    endedAtMs?: number,
    reached?: (day: DayRecord) => void,
  ): Promise<DayRecord | null>;
  /**
   * Today's goal was met by its verses: the day is kept as met, with whatever minutes it has. Null, and nothing is
   * kept, with the goal switched off or not known yet. `reached` as in `add`.
   */
  meet(reached?: (day: DayRecord) => void): Promise<DayRecord | null>;
  /** Resolved setting 0..120. Recheck today only, without inventing a day. */
  setGoal(goal: number): Promise<DayRecord | null>;
  /**
   * Pass the account id captured before the request. Stale responses are ignored.
   * Today's incoming row is judged by the known goal before it is merged, as the
   * row here has been, so the result does not depend on which side held which.
   */
  put(days: readonly DayRecord[], owner?: string | null): Promise<void>;
  /** Local writes, other tabs and midnight. Empty dates mean refresh the view. */
  subscribe(listener: (dates: readonly LocalDate[]) => void): () => void;
  clear(): Promise<void>;
};

/** Named exports of the daily module, shared by the typing pages, profile and sync. */
export type DailyFunctions = {
  localDate(at?: Date, timeZone?: string): LocalDate;
  /** One timer per verse attempt. Feed event.timeStamp, get just this gap in ms. */
  createReadTimer(): (timeStamp: number) => number;
  /** Today only. Zero elapsed time rechecks the goal without adding minutes. */
  updateDay(
    previous: DayRecord | undefined,
    today: LocalDate,
    goal: number,
    elapsedMs: number,
  ): DayRecord | null;
  dailyGoal(
    days: readonly DayRecord[],
    goal: number | null,
    today?: LocalDate,
  ): DailyGoal;
  streak(
    days: readonly DayRecord[],
    goal: number | null,
    today?: LocalDate,
  ): Streak;
  /** Drop invalid rows. Keep max minutes and the smallest earned goal.
   * With no win, use the longer row's goal, breaking ties by larger goal. */
  mergeDayRecords(a: readonly unknown[], b: readonly unknown[]): DayRecord[];
  /** Server bounds. Supply today's date explicitly. Zero-goal days stay local. */
  isDayRecord(
    value: unknown,
    today: LocalDate,
    firstDay?: LocalDate,
  ): value is DayRecord;
  /** Validate the entire submission for one person, including date uniqueness. */
  isDayRecordBatch(
    value: unknown,
    today: LocalDate,
    firstDay?: LocalDate,
  ): value is DayRecord[];
};
