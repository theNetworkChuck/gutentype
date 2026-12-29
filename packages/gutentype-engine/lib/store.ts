import {
  type CompactVerse,
  compactVerse,
  expandVerse,
  type TypedVerse,
} from "./record.ts";

/** Separate IndexedDB database. Read's per-verse progress rows must work on older builds. */
export const keysDbName = "gutentype-keystrokes";
export const keysStoreName = "verses";

export type KeysSnapshot = {
  readonly owner: string | null;
  readonly records: readonly TypedVerse[];
  readonly pending: boolean;
  readonly temporary: boolean;
};

/** One browser view for Read, Learn and the shared score hook. */
export type KeysStore = {
  load(): Promise<void>;
  getSnapshot(): KeysSnapshot;
  subscribe(listener: () => void): () => void;
  /** Read only. Append synchronously, including repeat readings. */
  record(verse: TypedVerse): void;
  /** Bind local history before a first sync. Never expose a previous owner's records. */
  setOwner(owner: string | null): Promise<void>;
  /** Only this owner's local finishes that have not been sent yet. */
  unsent(owner: string): Promise<readonly TypedVerse[]>;
  /** After a 204, mark every finish in that batch sent, including any the server skipped. */
  markSent(owner: string, rows: readonly TypedVerse[]): Promise<void>;
  /** Merge server records only for the active owner and mark the merged finishes sent. */
  merge(owner: string, rows: readonly TypedVerse[]): Promise<void>;
  clear(owner: string): Promise<void>;
  settled(): Promise<void>;
};

// IndexedDB keys cannot be null. An account id is always a string.
const guest = 0;
const bindings = "bindings";
type Stored = CompactVerse & { owner: string | typeof guest; sent: boolean };

function open(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(keysDbName, 1);
    let blocked = false;
    request.onblocked = () => {
      blocked = true;
      reject(new Error("Keystroke storage blocked"));
    };
    request.onerror = () => reject(request.error);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(bindings);
      const store = request.result.createObjectStore(keysStoreName, {
        keyPath: ["owner", "finishedAt"],
      });
      store.createIndex("owner", "owner");
    };
    request.onsuccess = () => {
      if (blocked) request.result.close();
      else resolve(request.result);
    };
  });
}

async function transaction(
  factory: IDBFactory,
  run: (store: IDBObjectStore) => void,
): Promise<void> {
  const db = await open(factory);
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([keysStoreName, bindings], "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      try {
        run(tx.objectStore(keysStoreName));
      } catch (err) {
        tx.abort();
        reject(err);
      }
    });
  } finally {
    db.close();
  }
}

/** Transfer guest rows and read the account inside one transaction, even with two tabs signing in. */
function read(store: IDBObjectStore, view: History, rows: Stored[]) {
  const { owner } = view;
  const index = store.index("owner");
  const load = () => {
    const request = index.getAll(owner ?? guest);
    request.onsuccess = () => {
      for (const row of request.result) rows.push(row);
    };
  };
  if (owner == null) return load();
  // A new binding after clear must be distinct even if the same person signs in again.
  const accounts = store.transaction.objectStore(bindings);
  const binding = accounts.get(owner);
  binding.onsuccess = () => {
    view.binding = binding.result ?? crypto.randomUUID();
    if (binding.result == null) accounts.put(view.binding, owner);
  };
  const request = index.getAll(guest);
  request.onsuccess = () => {
    for (const row of request.result) {
      store.put({ ...row, owner });
      store.delete([guest, row.finishedAt]);
    }
    load();
  };
}

type History = ReturnType<typeof historyOf>;

function historyOf(owner: string | null) {
  return {
    owner,
    binding: null as string | null,
    records: new Map<number, TypedVerse>(),
    sent: new Set<number>(),
  };
}

/** A tab's view. Only finishes and acknowledgements write rows, never a rewrite of the history. */
export function createKeysStore(factory?: IDBFactory | null): KeysStore {
  const listeners = new Set<() => void>();
  let current = historyOf(null);
  let snapshot: KeysSnapshot = {
    owner: null,
    records: [],
    pending: true,
    temporary: false,
  };
  let started = false;
  let tail = Promise.resolve();
  const publish = (changes: Partial<KeysSnapshot>) => {
    snapshot = { ...snapshot, ...changes };
    for (const notify of listeners) notify();
  };
  const queue = (run: () => Promise<void>) => {
    const result = tail.then(run);
    tail = result.catch(() => publish({ temporary: true }));
    return result;
  };
  const save = async (
    run: (store: IDBObjectStore) => void,
    erase = false,
  ): Promise<boolean> => {
    try {
      const db = factory === undefined ? globalThis.indexedDB : factory;
      if (db) {
        await transaction(db, run);
        return true;
      }
    } catch {
      if (erase) throw new Error("Could not erase the local keystroke record");
      // Private mode and quota failures must not interrupt the next verse.
    }
    if (!snapshot.temporary) publish({ temporary: true });
    return false;
  };
  const records = () =>
    [...current.records.values()].sort((a, b) => a.finishedAt - b.finishedAt);

  // The check and the write must be atomic. A sync in another tab can outlive sign-out.
  async function write(view: History, run: (store: IDBObjectStore) => void) {
    const { owner, binding } = view;
    if (owner == null) return save(run);
    if (binding == null) return false;
    let expired = false;
    await save((store) => {
      const check = store.transaction.objectStore(bindings).get(owner);
      check.onsuccess = () => {
        if (check.result === binding) run(store);
        else expired = true;
      };
    });
    if (expired && current === view) void setOwner(null);
    return !expired;
  }

  function setOwner(owner: string | null): Promise<void> {
    if (started && current.owner === owner) return tail;
    started = true;
    const previous = current;
    const next = historyOf(owner);
    current = next;
    const ready = queue(async () => {
      const rows: Stored[] = [];
      if (await save((store) => read(store, next, rows))) {
        for (const row of rows) {
          try {
            const verse = expandVerse(row);
            next.records.set(verse.finishedAt, verse);
            if (row.sent) next.sent.add(verse.finishedAt);
          } catch {
            // An unreadable entry cannot invalidate every other verse.
          }
        }
      } else if (previous.owner == null) {
        for (const [time, verse] of previous.records)
          next.records.set(time, verse);
      }
      if (current === next) publish({ records: records(), pending: false });
    });
    publish({ owner, records: [], pending: true });
    return ready;
  }
  const load = () => setOwner(current.owner);

  function record(verse: TypedVerse) {
    if (!started) void load();
    const target = current;
    const { owner, records } = target;
    if (records.has(verse.finishedAt)) return;
    records.set(verse.finishedAt, verse);
    void queue(async () => {
      await write(target, (store) =>
        store.put({
          ...compactVerse(verse),
          owner: owner ?? guest,
          sent: false,
        }),
      );
    });
    publish({ records: [...snapshot.records, verse] });
  }

  function received(
    owner: string,
    rows: readonly TypedVerse[],
    merge: boolean,
  ) {
    const target = current;
    return queue(async () => {
      if (current !== target || owner !== target.owner) return;
      const changed: TypedVerse[] = [];
      let added = false;
      for (const row of rows) {
        const time = row.finishedAt;
        if (target.sent.has(time)) continue;
        if (!target.records.has(time)) {
          if (!merge) continue;
          target.records.set(time, row);
          added = true;
        }
        target.sent.add(time);
        changed.push(target.records.get(time)!);
      }
      if (!changed.length) return;
      await write(target, (store) => {
        for (const verse of changed)
          store.put({ ...compactVerse(verse), owner, sent: true });
      });
      if (current === target) publish(added ? { records: records() } : {});
    });
  }

  return {
    load,
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    record,
    setOwner,
    async unsent(owner) {
      await tail;
      return owner === current.owner
        ? snapshot.records.filter((row) => !current.sent.has(row.finishedAt))
        : [];
    },
    markSent: (owner, rows) => received(owner, rows, false),
    merge: (owner, rows) => received(owner, rows, true),
    clear(owner) {
      const erased = queue(async () => {
        await save((store) => {
          store.transaction.objectStore(bindings).delete(owner);
          const request = store.index("owner").getAllKeys(owner);
          request.onsuccess = () => {
            for (const key of request.result) store.delete(key);
          };
        }, true);
      });
      if (current.owner !== owner) return erased;
      const hidden = setOwner(null);
      return erased.then(() => hidden);
    },
    settled: () => tail,
  };
}

export const keysStore = createKeysStore();
