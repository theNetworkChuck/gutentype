import { type DailyState, type DayRecord, type LocalDays } from "./contract.ts";
import { isGoal, updateDay } from "./daily-goal.ts";
import { isLocalDate, localDate, splitTyping } from "./dates.ts";
import { isStoredDay, mergeDayRecords } from "./day-records.ts";

export const dailyDbName = "gutentype-daily";
const daysStore = "days";
const settingsStore = "settings";

function storage(): IDBFactory | null {
  try {
    return globalThis.indexedDB ?? null;
  } catch {
    return null;
  }
}

function open(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(dailyDbName, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore(daysStore, { keyPath: "date" });
      db.createObjectStore(settingsStore);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Resolve only after commit, including writes scheduled by the read callbacks. */
function transaction<T>(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  start: (days: IDBObjectStore, settings: IDBObjectStore) => T,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction([daysStore, settingsStore], mode);
    tx.onabort = () => reject(tx.error ?? new Error());
    try {
      const result = start(
        tx.objectStore(daysStore),
        tx.objectStore(settingsStore),
      );
      tx.oncomplete = () => resolve(result);
    } catch (error) {
      tx.abort();
      reject(error);
    }
  });
}

function knownGoal(value: unknown): number | null {
  return isGoal(value) ? value : null;
}

/** One browser, one row per date. No result history, verse data or network access. */
export class IdbDays implements LocalDays {
  #connection?: Promise<IDBDatabase | null>;
  #memory: Pick<DailyState, "goal" | "days"> = {
    goal: null,
    days: [],
  };

  constructor(
    private readonly factory: IDBFactory | null = storage(),
    private readonly today: () => string = localDate,
  ) {}

  // Keep one connection for the keystroke path. Only fall back to memory when
  // storage is unavailable, never treat a failed transaction as a saved day.
  #db(): Promise<IDBDatabase | null> {
    if (!this.factory) return Promise.resolve(null);
    return (this.#connection ??= open(this.factory)
      .then((db) => {
        db.onversionchange = db.onclose = () => {
          this.#connection = undefined;
          db.close();
        };
        return db;
      })
      .catch((error) => {
        if (
          error?.name === "SecurityError" ||
          error?.name === "InvalidStateError"
        )
          return null;
        this.#connection = undefined;
        throw error;
      }));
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
    const db = await this.#db();
    if (!db)
      return { ...structuredClone(this.#memory), owner: null, temporary: true };
    const { records, setting } = await transaction(
      db,
      "readonly",
      (days, settings) => ({
        records: days.getAll(),
        setting: settings.get("goal"),
      }),
    );
    return {
      owner: null,
      temporary: false,
      goal: knownGoal(setting.result),
      days: records.result.filter(isStoredDay),
    };
  }

  async add(elapsedMs: number, endedAtMs?: number): Promise<DayRecord | null> {
    if (endedAtMs == null && this.today !== localDate)
      return this.#update(elapsedMs);
    const parts = splitTyping(elapsedMs, endedAtMs ?? Date.now());
    const results = await Promise.all(
      parts.map(({ date, elapsedMs }) =>
        this.#update(elapsedMs, undefined, date),
      ),
    );
    return results.at(-1) ?? null;
  }

  setGoal(goal: number): Promise<DayRecord | null> {
    return this.#update(0, goal);
  }

  async #update(
    elapsedMs: number,
    newGoal?: number,
    date = this.today(),
  ): Promise<DayRecord | null> {
    if (
      !isLocalDate(date) ||
      !Number.isFinite(elapsedMs) ||
      elapsedMs < 0 ||
      (newGoal !== undefined && !isGoal(newGoal))
    )
      throw new RangeError();
    const db = await this.#db();
    if (!db) {
      const goal = newGoal ?? this.#memory.goal;
      const days = this.#memory.days;
      const next = updateDay(
        days.find((d) => d.date === date),
        date,
        goal ?? 0,
        elapsedMs,
      );
      this.#memory = {
        goal,
        days: next
          ? mergeDayRecords(
              days.filter((d) => d.date !== date),
              [next],
            )
          : days,
      };
      return next;
    }

    let next: DayRecord | null = null;
    await transaction(db, "readwrite", (days, settings) => {
      // Requests within one transaction run in order. Only read today's row.
      const setting = settings.get("goal");
      const record = days.get(date);
      record.onsuccess = () => {
        const goal = newGoal ?? knownGoal(setting.result);
        const previous = isStoredDay(record.result) ? record.result : undefined;
        next = updateDay(previous, date, goal ?? 0, elapsedMs);
        if (newGoal !== undefined) settings.put(goal, "goal");
        if (next) days.put(next);
      };
    });
    return next;
  }

  async put(
    rows: readonly DayRecord[],
    owner: string | null = null,
  ): Promise<void> {
    if (owner != null) throw new Error("Owner binding pending");
    if (!rows.length) return;
    for (const row of rows) {
      if (!isStoredDay(row)) throw new RangeError();
    }
    const incoming = mergeDayRecords([], rows);
    const date = this.today();
    // The bar uses the active goal today. Commit the same result before
    // tomorrow's streak depends on the stored flag alone.
    const recheck = (day: DayRecord, goal: number | null) =>
      goal != null && day.date === date
        ? (updateDay(day, date, goal, 0) ?? day)
        : day;
    const db = await this.#db();
    if (!db) {
      const { days, goal } = this.#memory;
      this.#memory = {
        goal,
        days: mergeDayRecords(days, incoming).map((day) => recheck(day, goal)),
      };
      return;
    }
    await transaction(db, "readwrite", (days, settings) => {
      const setting = settings.get("goal");
      for (const row of incoming) {
        const record = days.get(row.date);
        record.onsuccess = () => {
          const have = record.result;
          const merged = isStoredDay(have)
            ? mergeDayRecords([have], [row])[0]
            : row;
          days.put(recheck(merged, knownGoal(setting.result)));
        };
      }
    });
  }

  async clear(): Promise<void> {
    const db = await this.#db();
    if (!db) {
      this.#memory = { goal: null, days: [] };
      return;
    }
    await transaction(db, "readwrite", (days, settings) => {
      days.clear();
      settings.clear();
    });
  }
}
