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

/** Two stretches of typing in one browser, never at the same time: the minutes add up. */
function sum(a: DayRecord, b: DayRecord): DayRecord {
  const { date, met, ...merged } = mergeDayRecords([a], [b])[0];
  const goal = merged.goal || Math.max(a.goal, b.goal);
  const minutes = Math.min(maxMinutes, a.minutes + b.minutes);
  return { date, minutes, goal, met: met || (goal > 0 && minutes >= goal) };
}

function eraseRows(data: DayData, owner: string) {
  if (data.owner === owner) data.clear();
  if (data.saved?.owner === owner) data.saved = undefined;
}

/** Keep one hidden account while guests use the regular, separate day rows. */
function bind(
  data: DayData,
  owner: string | null,
  date: string,
  accountGoal?: number | null,
) {
  if (owner == null) {
    if (data.owner != null) {
      data.saved = {
        owner: data.owner,
        goal: data.goal,
        days: [...data.days.values()],
        offDays: [...data.offDays.values()],
      };
      data.clear();
    }
    return;
  }
  if (data.owner != null && data.owner !== owner) data.clear();
  const saved = data.saved;
  data.saved = undefined;
  if (saved?.owner === owner) {
    // Guest rows began empty when this account was hidden, so nothing in them
    // is in its own rows too. Both copies become one here, so no minute counts twice.
    for (const off of [false, true]) {
      const records = off ? data.offDays : data.days;
      for (const day of off ? saved.offDays : saved.days) {
        if (!isStoredDay(day)) continue;
        const guest = records.get(day.date);
        data.set(guest ? { ...day, ...sum(day, guest) } : day, off);
      }
    }
    data.goal = saved.goal ?? data.goal;
  }
  data.owner = owner;
  data.goal = accountGoal ?? data.goal;
  if (data.goal) credit(data, date, 0);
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
    unerased: readonly string[] = [],
  ): Promise<DailyState> {
    if (owner != null && (typeof owner !== "string" || !owner.trim()))
      throw new RangeError();
    if (accountGoal != null && !isGoal(accountGoal)) throw new RangeError();
    const date = this.today();
    this.#owner = owner;
    // A write that failed is run again when storage recovers, long after this.
    let again = false;
    const state = await this.#store.run("readwrite", null, (data) => {
      for (const gone of unerased) eraseRows(data, gone);
      bind(data, owner, date, accountGoal);
      if (!again) this.#owner = owner; // A `follow` queued before this one may have changed it.
      again = true;
      return snapshot(data, owner, date);
    });
    return { ...state, temporary: this.#store.temporary };
  }

  async follow(refused?: string): Promise<DailyState> {
    const before = this.#owner;
    const date = this.today();
    const mode = refused == null ? "readonly" : "readwrite";
    let again = false;
    const state = await this.#store.run(mode, null, (data) => {
      if (refused != null && data.owner === refused) {
        const { goal } = data;
        bind(data, null, date);
        data.goal = goal;
      }
      // Unless `setOwner` or `signOut` was called meanwhile: that one is newer.
      if (!again && this.#owner === before) this.#owner = data.owner;
      again = true;
      return snapshot(data, this.#owner, date);
    });
    return { ...state, temporary: this.#store.temporary };
  }

  async signOut(): Promise<DailyState> {
    if (this.#owner != null) await this.erase(this.#owner);
    return this.read();
  }

  async erase(
    owner: string,
    wanted: () => boolean = () => true,
  ): Promise<boolean> {
    if (this.#owner === owner) this.#owner = null;
    let again = false;
    await this.#store.run("readwrite", null, (data) => {
      // Another tab may have changed sessions since the button was pressed.
      if (!again || wanted()) eraseRows(data, owner);
      again = true;
    });
    return !this.#store.temporary || this.#store.erase(owner);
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

  binding(owner: string): Promise<"nothing" | "claims" | "erases"> {
    return this.#store.run("readonly", null, (data) => {
      if (data.owner === owner) return "nothing";
      const other = data.owner ?? data.saved?.owner ?? owner;
      return other === owner ? "claims" : "erases";
    });
  }

  apart(): Promise<{ on: DayRecord[]; off: DayRecord[] }> {
    const owner = this.#owner;
    return this.#store.run("readonly", null, (data) => {
      const rows = (days: ReadonlyMap<string, DayRecord>) =>
        mergeDayRecords([], data.owner === owner ? [...days.values()] : []);
      return { on: rows(data.days), off: rows(data.offDays) };
    });
  }

  async add(
    elapsedMs: number,
    endedAtMs?: number,
    reached?: (day: DayRecord) => void,
  ): Promise<DayRecord | null> {
    // Stamp the input before queuing work. An IDB request may complete tomorrow.
    const parts =
      endedAtMs == null && this.today !== localDate
        ? [{ date: this.today(), elapsedMs }]
        : splitTyping(elapsedMs, endedAtMs ?? Date.now());
    return this.#update(parts, undefined, reached);
  }

  async meet(reached?: (day: DayRecord) => void): Promise<DayRecord | null> {
    const owner = this.#owner;
    const date = this.today();
    // A write that failed is run again when storage recovers, long after this.
    let again = false;
    return this.#store.run("readwrite", [date], (data) => {
      if (data.owner !== owner || !data.goal) return null;
      const have = data.days.get(date);
      const day =
        have?.met === true
          ? have
          : { date, minutes: have?.minutes ?? 0, goal: data.goal, met: true };
      if (day !== have) {
        data.set(day, false);
        if (!again) reached?.(day);
      }
      again = true;
      return day;
    });
  }

  async setGoal(goal: number): Promise<DayRecord | null> {
    if (!isGoal(goal)) throw new RangeError();
    return this.#update([{ date: this.today(), elapsedMs: 0 }], goal);
  }

  async #update(
    parts: readonly { date: string; elapsedMs: number }[],
    newGoal?: number,
    reached?: (day: DayRecord) => void,
  ): Promise<DayRecord | null> {
    if (!parts.length) return null;
    for (const { date, elapsedMs } of parts) {
      if (!isLocalDate(date) || !Number.isFinite(elapsedMs) || elapsedMs < 0)
        throw new RangeError();
    }
    const owner = this.#owner;
    const today = this.today();
    // A write that failed is run again when storage recovers, long after this.
    let again = false;
    return this.#store.run(
      "readwrite",
      parts.map((p) => p.date),
      (data) => {
        if (data.owner !== owner) return null;
        if (newGoal !== undefined) data.goal = newGoal;
        for (const { date, elapsedMs } of parts) {
          const before = data.days.get(date)?.met === true;
          credit(data, date, elapsedMs);
          const day = data.days.get(date);
          if (!again && !before && day?.met) reached?.(day);
        }
        again = true;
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
          const judged =
            (!off && row.date === date && data.goal
              ? updateDay(row, date, data.goal, 0)
              : null) ?? row;
          data.set(have ? mergeDayRecords([have], [judged])[0] : judged, off);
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
