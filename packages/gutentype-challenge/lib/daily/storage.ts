import { Changes } from "./changes.ts";
import { type DayRecord } from "./contract.ts";
import { isGoal } from "./daily-goal.ts";
import { isStoredDay } from "./day-records.ts";

export const dailyDbName = "gutentype-daily";
const daysStore = "days";
const settingsStore = "settings";
const storageTimeout = 600;

export function storage(): IDBFactory | null {
  try {
    return globalThis.indexedDB ?? null;
  } catch {
    return null;
  }
}

function open(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(dailyDbName, 1);
    let expired = false;
    const fail = () => {
      expired = true;
      clearTimeout(timer);
      reject(new Error("Daily storage unavailable"));
    };
    const timer = setTimeout(fail, storageTimeout);
    request.onblocked = request.onerror = fail;
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore(daysStore, { keyPath: "date" });
      db.createObjectStore(settingsStore);
    };
    request.onsuccess = () => {
      clearTimeout(timer);
      if (expired) request.result.close();
      else resolve(request.result);
    };
  });
}

/** A page copy survives a failed transaction. Only touched rows are flushed. */
export class DayData {
  owner: string | null = null;
  goal: number | null = null;
  readonly days = new Map<string, DayRecord>();
  readonly changed = new Set<string>();
  cleared = false;

  set(day: DayRecord) {
    const old = this.days.get(day.date);
    if (
      old &&
      old.goal === day.goal &&
      old.minutes === day.minutes &&
      old.met === day.met
    )
      return;
    // Keep fields written by newer clients on disk. Snapshots and merges
    // project just the four fields this version understands.
    this.days.set(day.date, { ...old, ...day });
    this.changed.add(day.date);
  }

  clear() {
    this.days.clear();
    this.changed.clear();
    this.owner = null;
    this.goal = null;
    this.cleared = true;
  }
}

function transaction(
  db: IDBDatabase,
  data: DayData,
  dates: readonly string[] | null,
  mode: IDBTransactionMode,
  apply: () => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction([daysStore, settingsStore], mode);
    let expired = false;
    const fail = () => {
      expired = true;
      clearTimeout(timer);
      reject(new Error("Daily transaction failed"));
      try {
        tx.abort();
      } catch {
        // Already closed or aborted.
      }
    };
    const timer = setTimeout(fail, storageTimeout);
    tx.onabort = fail;
    tx.oncomplete = () => {
      clearTimeout(timer);
      resolve();
    };
    const days = tx.objectStore(daysStore);
    const settings = tx.objectStore(settingsStore);
    // IDB dispatches requests in order. Apply synchronously while the
    // transaction is active and other tabs cannot interleave their writes.
    const all = dates == null ? days.getAll() : null;
    const some = dates?.map((date) => days.get(date));
    const owner = settings.get("owner");
    const goal = settings.get("goal");
    goal.onsuccess = () => {
      if (expired) return;
      try {
        const current = owner.result ?? null;
        data.goal = isGoal(goal.result) ? goal.result : null;
        if (dates == null || current !== data.owner) data.days.clear();
        else for (const date of dates) data.days.delete(date);
        data.owner = current;
        const records = all ? all.result : some!.map((r) => r.result);
        for (const day of records) {
          if (isStoredDay(day)) data.days.set(day.date, day);
        }
        apply();
        if (data.cleared) {
          days.clear();
          settings.clear();
        }
        if (data.owner != null && (data.cleared || data.owner !== current))
          settings.put(data.owner, "owner");
        if (data.goal != null && (data.cleared || data.goal !== goal.result))
          settings.put(data.goal, "goal");
        for (const date of data.changed) days.put(data.days.get(date));
      } catch {
        fail();
      }
    };
  });
}

class DayStorage {
  readonly changes = new Changes(dailyDbName);
  readonly #data = new DayData();
  #db?: IDBDatabase;
  #queue = Promise.resolve();
  temporary: boolean;

  constructor(private readonly factory: IDBFactory | null) {
    this.temporary = !factory;
  }

  /** Serialize the page copy too, including the transition to memory. */
  run<T>(
    mode: IDBTransactionMode,
    dates: readonly string[] | null,
    change: (data: DayData) => T,
  ): Promise<T> {
    const result = this.#queue.then(async () => {
      let applied = false;
      let value: T;
      let notice: string[] | undefined;
      const wasTemporary = this.temporary;
      const apply = () => {
        const { goal, owner } = this.#data;
        this.#data.changed.clear();
        this.#data.cleared = false;
        value = change(this.#data);
        applied = true;
        if (this.#data.cleared || owner !== this.#data.owner) notice = [];
        else if (goal !== this.#data.goal || this.#data.changed.size)
          notice = [...this.#data.changed];
      };
      if (!this.temporary) {
        try {
          if (!this.#db) {
            const db = await open(this.factory!);
            db.onversionchange = db.onclose = () => {
              if (this.#db === db) this.#db = undefined;
              db.close();
            };
            this.#db = db;
            dates = null; // Warm the fallback once, then read just the affected rows.
          }
          await transaction(this.#db, this.#data, dates, mode, apply);
        } catch {
          this.temporary = true;
          this.#db?.close();
          this.#db = undefined;
        }
      }
      // A late abort (e.g. quota) already applied the increment to the copy.
      if (!applied) apply();
      if (notice || wasTemporary !== this.temporary)
        this.changes.publish(notice ?? [], this.temporary);
      return value!;
    });
    this.#queue = result.then(
      () => {},
      () => {},
    );
    return result;
  }
}

// Each window gets its own module. Separate factories model separate browsers.
const stores = new WeakMap<IDBFactory, DayStorage>();
const memory = new DayStorage(null);

export function pageStorage(factory: IDBFactory | null): DayStorage {
  if (!factory) return memory;
  let store = stores.get(factory);
  if (!store) stores.set(factory, (store = new DayStorage(factory)));
  return store;
}
