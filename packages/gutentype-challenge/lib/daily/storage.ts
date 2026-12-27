import { Changes } from "./changes.ts";
import { type DayRecord } from "./contract.ts";
import { isGoal } from "./daily-goal.ts";
import { isStoredDay } from "./day-records.ts";

export const dailyDbName = "gutentype-daily";
const daysStore = "days";
const offStore = "offDays";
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
    const request = factory.open(dailyDbName, 2);
    let expired = false;
    const fail = () => {
      expired = true;
      clearTimeout(timer);
      reject(new Error("Daily storage unavailable"));
    };
    const timer = setTimeout(fail, storageTimeout);
    request.onblocked = request.onerror = fail;
    request.onupgradeneeded = ({ oldVersion }) => {
      const db = request.result;
      if (oldVersion === 0) {
        db.createObjectStore(daysStore, { keyPath: "date" });
        db.createObjectStore(settingsStore);
      }
      db.createObjectStore(offStore, { keyPath: "date" });
    };
    request.onsuccess = () => {
      clearTimeout(timer);
      if (expired) request.result.close();
      else resolve(request.result);
    };
  });
}

type SavedAccount = {
  owner: string;
  goal: number | null;
  days: DayRecord[];
  offDays: DayRecord[];
};

/** A page copy survives a failed transaction. Only touched rows are flushed. */
export class DayData {
  saved?: SavedAccount;
  owner: string | null = null;
  goal: number | null = null;
  readonly days = new Map<string, DayRecord>();
  // The same four fields, isolated so an earned row can never absorb off time.
  readonly offDays = new Map<string, DayRecord>();
  readonly changed = new Set<string>();
  cleared = false;

  set(day: DayRecord, off = false) {
    const records = off ? this.offDays : this.days;
    const old = records.get(day.date);
    if (
      old &&
      old.goal === day.goal &&
      old.minutes === day.minutes &&
      old.met === day.met
    )
      return;
    // Keep fields written by newer clients on disk. Snapshots and merges
    // project just the four fields this version understands.
    records.set(day.date, { ...old, ...day });
    this.changed.add(day.date);
  }

  clear() {
    this.days.clear();
    this.offDays.clear();
    this.changed.clear();
    this.owner = null;
    this.goal = null;
    this.cleared = true;
  }
}

function readRows(store: IDBObjectStore, dates: readonly string[] | null) {
  const all = dates == null ? store.getAll() : null;
  const some = dates?.map((date) => store.get(date));
  return (rows: Map<string, DayRecord>, ownerChanged: boolean) => {
    if (dates == null || ownerChanged) rows.clear();
    else for (const date of dates) rows.delete(date);
    const values = all ? all.result : some!.map((r) => r.result);
    for (const day of values) if (isStoredDay(day)) rows.set(day.date, day);
  };
}

function transaction(
  db: IDBDatabase,
  data: DayData,
  dates: readonly string[] | null,
  mode: IDBTransactionMode,
  apply: () => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction([daysStore, offStore, settingsStore], mode);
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
    const off = tx.objectStore(offStore);
    const settings = tx.objectStore(settingsStore);
    // IDB dispatches requests in order. Apply synchronously while the
    // transaction is active and other tabs cannot interleave their writes.
    const loadDays = readRows(days, dates);
    const loadOff = readRows(off, dates);
    // The hidden account is only needed for a full session change or reload.
    const saved = dates == null ? settings.get("savedAccount") : null;
    const owner = settings.get("owner");
    const goal = settings.get("goal");
    goal.onsuccess = () => {
      if (expired) return;
      try {
        const current = owner.result ?? null;
        data.goal = isGoal(goal.result) ? goal.result : null;
        loadDays(data.days, current !== data.owner);
        loadOff(data.offDays, current !== data.owner);
        data.owner = current;
        if (saved) data.saved = saved.result;
        apply();
        if (data.cleared) {
          days.clear();
          off.clear();
          settings.delete("owner");
          settings.delete("goal");
        }
        if (saved && data.saved !== saved.result) {
          if (data.saved) settings.put(data.saved, "savedAccount");
          else settings.delete("savedAccount");
        }
        if (data.owner != null && (data.cleared || data.owner !== current))
          settings.put(data.owner, "owner");
        if (data.goal != null && (data.cleared || data.goal !== goal.result))
          settings.put(data.goal, "goal");
        for (const date of data.changed) {
          if (data.days.has(date)) days.put(data.days.get(date));
          if (data.offDays.has(date)) off.put(data.offDays.get(date));
        }
      } catch {
        fail();
      }
    };
  });
}

/** A quota failure can prevent writes while still allowing deletion. Check
 * ownership again inside the transaction in case another tab has signed in. */
async function clearDurableCopy(factory: IDBFactory, owner: string | null) {
  let db: IDBDatabase | undefined;
  try {
    db = await open(factory);
    const stored = new DayData();
    await transaction(db, stored, null, "readwrite", () => {
      if (stored.owner === owner) stored.clear();
      if (stored.saved?.owner === owner) stored.saved = undefined;
    });
    return stored.cleared;
  } catch {
    // Storage is still unavailable. Keep the page in temporary mode.
    return false;
  } finally {
    db?.close();
  }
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
      let previousOwner: string | null = null;
      const wasTemporary = this.temporary;
      const apply = () => {
        const { goal, owner, saved } = this.#data;
        previousOwner = owner;
        this.#data.changed.clear();
        this.#data.cleared = false;
        value = change(this.#data);
        applied = true;
        if (
          this.#data.cleared ||
          owner !== this.#data.owner ||
          saved !== this.#data.saved
        )
          notice = [];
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
      const erased =
        this.temporary &&
        this.#data.cleared &&
        this.#data.saved?.owner !== previousOwner &&
        this.factory &&
        (await clearDurableCopy(this.factory, previousOwner));
      if (notice || wasTemporary !== this.temporary)
        this.changes.publish(notice ?? [], this.temporary && !erased);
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
