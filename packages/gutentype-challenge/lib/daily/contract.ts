/** Local calendar date (YYYY-MM-DD), independent of the current UTC offset. */
export type LocalDate = string;

/** The only four fields stored for a day. Minutes include partial minutes. */
export type DayRecord = {
  readonly date: LocalDate;
  readonly minutes: number;
  /** Whole minutes. Zero is local only, for typing with the goal switched off. */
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
  readonly goal: number;
  readonly days: readonly DayRecord[];
};

/** new IdbDays() in the browser. Each write is an atomic change to local data. */
export type LocalDays = {
  read(): Promise<DailyState>;
  /** Add a new Learn result.time or one Read gap, in milliseconds. Never seed from history. */
  add(elapsedMs: number): Promise<DayRecord | null>;
  /** 0..120, default 30. Recheck today only, without creating an empty day. */
  setGoal(goal: number): Promise<DayRecord | null>;
  /** Merge incoming records without overwriting newer typing. */
  put(days: readonly DayRecord[]): Promise<void>;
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
    goal: number,
    today?: LocalDate,
  ): DailyGoal;
  streak(days: readonly DayRecord[], goal: number, today?: LocalDate): Streak;
  mergeDayRecords(
    a: readonly DayRecord[],
    b: readonly DayRecord[],
  ): DayRecord[];
  /** Server bounds. Supply today's date explicitly. Zero-goal days stay local. */
  isDayRecord(value: unknown, today: LocalDate): value is DayRecord;
  /** Validate the entire submission for one person, including date uniqueness. */
  isDayRecordBatch(value: unknown, today: LocalDate): value is DayRecord[];
};
