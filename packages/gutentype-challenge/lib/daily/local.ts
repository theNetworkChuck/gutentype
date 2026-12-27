import { type DailyState, type DayRecord, type LocalDays } from "./contract.ts";
import { isGoal, updateDay } from "./daily-goal.ts";
import { isLocalDate, localDate, splitTyping } from "./dates.ts";
import { isStoredDay, mergeDayRecords } from "./day-records.ts";
import { pageStorage, storage } from "./storage.ts";

export { dailyDbName } from "./storage.ts";

/** One browser, one row per date. No result history, verse data or network access. */
export class IdbDays implements LocalDays {
  readonly #store: ReturnType<typeof pageStorage>;

  constructor(
    factory: IDBFactory | null = storage(),
    private readonly today: () => string = localDate,
  ) {
    this.#store = pageStorage(factory);
  }

  async setOwner(
    owner: string | null,
    accountGoal?: number | null,
  ): Promise<DailyState> {
    throw new Error("Owner binding pending");
  }

  subscribe(listener: (dates: readonly string[]) => void): () => void {
    return () => {};
  }

  async read(): Promise<DailyState> {
    const state = await this.#store.run("readonly", null, ({ days, goal }) => ({
      goal,
      days: mergeDayRecords([], [...days.values()]),
    }));
    return { ...state, owner: null, temporary: this.#store.temporary };
  }

  async add(elapsedMs: number, endedAtMs?: number): Promise<DayRecord | null> {
    // Stamp the input before queuing work. An IDB request may complete tomorrow.
    const parts =
      endedAtMs == null && this.today !== localDate
        ? [{ date: this.today(), elapsedMs }]
        : splitTyping(elapsedMs, endedAtMs ?? Date.now());
    return this.#update(parts);
  }

  async setGoal(goal: number): Promise<DayRecord | null> {
    if (!isGoal(goal)) throw new RangeError();
    return this.#update([{ date: this.today(), elapsedMs: 0 }], goal);
  }

  async #update(
    parts: readonly { date: string; elapsedMs: number }[],
    newGoal?: number,
  ): Promise<DayRecord | null> {
    if (!parts.length) return null;
    for (const { date, elapsedMs } of parts) {
      if (!isLocalDate(date) || !Number.isFinite(elapsedMs) || elapsedMs < 0)
        throw new RangeError();
    }
    return this.#store.run(
      "readwrite",
      parts.map((p) => p.date),
      (data) => {
        if (newGoal !== undefined) data.goal = newGoal;
        let next: DayRecord | null = null;
        for (const { date, elapsedMs } of parts) {
          next = updateDay(
            data.days.get(date),
            date,
            data.goal ?? 0,
            elapsedMs,
          );
          if (next) data.set(next);
        }
        return next && { ...next };
      },
    );
  }

  async put(
    rows: readonly DayRecord[],
    owner: string | null = null,
  ): Promise<void> {
    if (owner != null) throw new Error("Owner binding pending");
    if (!rows.length) return;
    if (!rows.every(isStoredDay)) throw new RangeError();
    const incoming = mergeDayRecords([], rows);
    const date = this.today();
    await this.#store.run(
      "readwrite",
      incoming.map((row) => row.date),
      (data) => {
        for (const row of incoming) {
          const have = data.days.get(row.date);
          const merged = have ? mergeDayRecords([have], [row])[0] : row;
          const checked =
            row.date === date && data.goal != null
              ? updateDay(merged, date, data.goal, 0)
              : null;
          data.set(checked ?? merged);
        }
      },
    );
  }

  async clear(): Promise<void> {
    await this.#store.run("readwrite", null, (data) => data.clear());
  }
}
