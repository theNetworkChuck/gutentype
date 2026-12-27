import { type DailyState, type DayRecord, type LocalDays } from "./contract.ts";
import { isGoal, maxMinutes, updateDay } from "./daily-goal.ts";
import { isLocalDate, localDate, splitTyping } from "./dates.ts";
import { isStoredDay, mergeDayRecords } from "./day-records.ts";
import { type DayData, pageStorage, storage } from "./storage.ts";

export { dailyDbName } from "./storage.ts";

function credit(data: DayData, date: string, elapsedMs: number) {
  const off = data.goal === 0;
  const previous = (off ? data.offDays : data.days).get(date);
  // An unjudged row in days was typed before settings arrived. Explicitly
  // disabled time lives only in offDays and can never be reclassified.
  const goal = data.goal ?? (previous?.met ? previous.goal : 0);
  const day =
    previous?.goal === 0 && goal > 0 ? { ...previous, goal } : previous;
  const next = updateDay(day, date, goal, elapsedMs);
  if (next) data.set(next, off);
}

// Only a local zero-goal row may include disabled time. The earned row always
// takes precedence. When enabled, the bar sees only eligible minutes.
function visibleDay(data: DayData, date: string, today: string) {
  const active = data.days.get(date);
  const off = data.offDays.get(date);
  if (!active) return off;
  if (date !== today || !off || data.goal !== 0 || active.met) return active;
  return {
    ...off,
    minutes: Math.min(maxMinutes, active.minutes + off.minutes),
  };
}

function snapshot(data: DayData, owner: string | null, today: string) {
  if (data.owner !== owner) return { owner, goal: null, days: [] };
  const dates = new Set([...data.days.keys(), ...data.offDays.keys()]);
  return {
    owner,
    goal: data.goal,
    days: mergeDayRecords(
      [],
      [...dates].map((date) => visibleDay(data, date, today)),
    ),
  };
}

/** One browser, one row per date. No result history, verse data or network access. */
export class IdbDays implements LocalDays {
  readonly #store: ReturnType<typeof pageStorage>;
  #owner: string | null = null;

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
    if (owner != null && (typeof owner !== "string" || !owner.trim()))
      throw new RangeError();
    if (accountGoal != null && !isGoal(accountGoal)) throw new RangeError();
    const date = this.today();
    const previous = this.#owner;
    this.#owner = owner;
    const state = await this.#store.run("readwrite", null, (data) => {
      // A stale sign-out must not erase a different account in another tab.
      if (owner == null && previous != null && previous !== data.owner)
        return snapshot(data, owner, date);
      if (data.owner != null && data.owner !== owner) data.clear();
      data.owner = owner;
      if (owner != null && accountGoal != null) {
        data.goal = accountGoal;
        if (accountGoal > 0) credit(data, date, 0);
      }
      return snapshot(data, owner, date);
    });
    return { ...state, temporary: this.#store.temporary };
  }

  subscribe(listener: (dates: readonly string[]) => void): () => void {
    return this.#store.changes.subscribe(listener);
  }

  async read(): Promise<DailyState> {
    const owner = this.#owner;
    const state = await this.#store.run("readonly", null, (data) =>
      snapshot(data, owner, this.today()),
    );
    return { ...state, temporary: this.#store.temporary };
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
    const owner = this.#owner;
    const today = this.today();
    return this.#store.run(
      "readwrite",
      parts.map((p) => p.date),
      (data) => {
        if (data.owner !== owner) return null;
        if (newGoal !== undefined) data.goal = newGoal;
        for (const { date, elapsedMs } of parts) credit(data, date, elapsedMs);
        const last = visibleDay(data, parts[parts.length - 1].date, today);
        if (!last) return null;
        const { date, minutes, goal, met } = last;
        return { date, minutes, goal, met };
      },
    );
  }

  async put(
    rows: readonly DayRecord[],
    owner: string | null = null,
  ): Promise<void> {
    if (owner !== this.#owner) return;
    if (!rows.length) return;
    if (!rows.every(isStoredDay)) throw new RangeError();
    const incoming = [
      ...mergeDayRecords(
        [],
        rows.filter((row) => row.goal > 0),
      ),
      ...mergeDayRecords(
        [],
        rows.filter((row) => row.goal === 0),
      ),
    ];
    const date = this.today();
    await this.#store.run(
      "readwrite",
      incoming.map((row) => row.date),
      (data) => {
        if (data.owner !== owner) return;
        for (const row of incoming) {
          const off = row.goal === 0;
          const have = (off ? data.offDays : data.days).get(row.date);
          const merged = have ? mergeDayRecords([have], [row])[0] : row;
          const checked =
            !off && row.date === date && data.goal
              ? updateDay(merged, date, data.goal, 0)
              : null;
          data.set(checked ?? merged, off);
        }
      },
    );
  }

  async clear(): Promise<void> {
    const owner = this.#owner;
    this.#owner = null;
    await this.#store.run("readwrite", null, (data) => {
      if (data.owner === owner) data.clear();
    });
  }
}
