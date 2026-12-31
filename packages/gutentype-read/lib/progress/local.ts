import { isVerseRow, rowKey, toVerseRow, type VerseRow } from "./rows.ts";

/**
 * Whose rows: an account's id, or null for the ones typed signed out. A row is only ever read, compared, replaced or
 * removed as a row of its owner.
 */
export type ReadOwner = string | null;

/** One owner's rows in this browser. */
export type LocalReadRows = {
  /** For an account, also takes over every row typed signed out: they go to the first account that signs in. */
  read(pack: string): Promise<VerseRow[]>;
  /** Writes each row unless this owner's stored row for that verse is newer. */
  put(rows: readonly VerseRow[]): Promise<void>;
  /** Removes each of these rows, unless this owner's stored row for that verse is newer. */
  drop(rows: readonly VerseRow[]): Promise<void>;
  /** Removes every row of this owner. */
  erase(): Promise<void>;
};

/** Every row with its owner. The builds that write no owner have a database of their own, `unownedReadDbName`. */
export const readDbName = "gutentype-read-owned";
export const readStoreName = "rows";
/** The rows of the builds before rows had an owner. Only ever read, so that such a build still finds what it left. */
export const unownedReadDbName = "gutentype-read";

const marksStoreName = "marks";
const copiedMark = "copied";
const keyPath = ["owner", "pack", "book", "chapter", "verse"];

// IndexedDB keys cannot be null. An account id is always a string, and every string sorts after every number.
const guest = 0;
type OwnerKey = string | typeof guest;
type OwnedRow = VerseRow & { readonly owner: OwnerKey };

const rowId = (owner: OwnerKey, row: VerseRow) => [
  owner,
  row.pack,
  row.book,
  row.chapter,
  row.verse,
];
/** Every key that begins with these: an array sorts after any string or number. */
const under = (...start: readonly (string | number)[]) =>
  IDBKeyRange.bound([...start], [...start, []]);
const accountRows = () => IDBKeyRange.lowerBound([""]);

function idb(): IDBFactory | null {
  try {
    return typeof indexedDB === "undefined" ? null : indexedDB;
  } catch {
    return null; // Blocked storage (some private modes) throws on access.
  }
}

function done<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function completed(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

/** The rows an earlier build left in this browser. Its database is never made here, and never written to. */
function unownedRows(factory: IDBFactory): Promise<VerseRow[]> {
  return new Promise((resolve, reject) => {
    const request = factory.open(unownedReadDbName);
    let missing = false;
    request.onupgradeneeded = () => {
      missing = true;
      request.transaction!.abort();
    };
    request.onerror = () => {
      if (missing) resolve([]);
      else reject(request.error);
    };
    request.onsuccess = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(readStoreName)) {
        db.close();
        resolve([]);
        return;
      }
      done(db.transaction(readStoreName).objectStore(readStoreName).getAll())
        .then((rows) => {
          resolve((rows as unknown[]).filter(isVerseRow).map(toVerseRow));
        }, reject)
        .finally(() => {
          db.close();
        });
    };
  });
}

/** Within a transaction: writes the row for its owner unless the stored one is newer. */
function putNewest(store: IDBObjectStore, owner: OwnerKey, row: VerseRow) {
  const request = store.get(rowId(owner, row));
  request.onsuccess = () => {
    const have: unknown = request.result;
    if (!isVerseRow(have) || have.ts <= row.ts) {
      store.put({ ...toVerseRow(row), owner } satisfies OwnedRow);
    }
  };
}

function openOwned(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(readDbName, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(readStoreName, { keyPath });
      request.result.createObjectStore(marksStoreName);
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("blocked"));
  });
}

/** Copies the rows of an earlier build in, once for a browser, as rows typed signed out: nobody wrote down whose. */
async function copyUnowned(factory: IDBFactory, db: IDBDatabase) {
  let rows: VerseRow[];
  try {
    rows = await unownedRows(factory);
  } catch {
    return; // Asked again the next time, and the rows of today are not held up by it.
  }
  const tx = db.transaction([readStoreName, marksStoreName], "readwrite");
  const finished = completed(tx);
  const mark = tx.objectStore(marksStoreName).get(copiedMark);
  mark.onsuccess = () => {
    if (mark.result != null) return; // Another tab was first, and an account can have taken them over since.
    for (const row of rows) {
      putNewest(tx.objectStore(readStoreName), guest, row);
    }
    tx.objectStore(marksStoreName).put(true, copiedMark);
  };
  await finished;
}

/** Runs one transaction on the rows, after the first one in a browser has the rows of an earlier build in. */
async function transaction(
  factory: IDBFactory,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => void,
): Promise<void> {
  const db = await openOwned(factory);
  try {
    const tx = db.transaction([readStoreName, marksStoreName], mode);
    const finished = completed(tx);
    let copied = false;
    const mark = tx.objectStore(marksStoreName).get(copiedMark);
    mark.onsuccess = () => {
      copied = mark.result != null;
      if (copied) run(tx.objectStore(readStoreName));
    };
    await finished;
    if (copied) return;
    await copyUnowned(factory, db);
    const second = db.transaction(readStoreName, mode);
    const secondFinished = completed(second);
    run(second.objectStore(readStoreName));
    await secondFinished;
  } finally {
    db.close();
  }
}

/** Within a transaction: every row typed signed out becomes the account's. */
function takeOver(store: IDBObjectStore, account: string, then: () => void) {
  const guests = store.getAll(under(guest));
  guests.onsuccess = () => {
    const rows = guests.result as unknown[];
    for (const row of rows) {
      if (isVerseRow(row)) putNewest(store, account, row);
    }
    if (rows.length > 0) store.delete(under(guest));
    // Answered after the reads above, so what is asked for then comes after the writes they ask for.
    store.count().onsuccess = then;
  };
}

/**
 * One owner's rows in IndexedDB `gutentype-read-owned`, store `rows`, key `[owner, pack, book, chapter, verse]`; with
 * no owner named, the rows typed signed out. Without IndexedDB (blocked storage) it keeps rows in memory for the
 * page's lifetime, so typing still works; nothing is ever sent anywhere instead.
 */
export class IdbReadRows implements LocalReadRows {
  static readonly #memory = new Map<OwnerKey, Map<string, VerseRow>>();
  readonly #owner: OwnerKey;

  constructor(owner: ReadOwner = null) {
    this.#owner = owner ?? guest;
  }

  async read(pack: string): Promise<VerseRow[]> {
    const owner = this.#owner;
    const factory = idb();
    if (factory == null) {
      if (owner !== guest) {
        await this.put([...IdbReadRows.#inMemory(guest).values()]);
        IdbReadRows.#memory.delete(guest);
      }
      return [...IdbReadRows.#inMemory(owner).values()].filter(
        (r) => r.pack === pack,
      );
    }
    let all: unknown[] = [];
    // Taken over and read in one transaction, even with two tabs signing in.
    await transaction(factory, "readwrite", (store) => {
      const readAll = () => {
        const rows = store.getAll(under(owner, pack));
        rows.onsuccess = () => {
          all = rows.result;
        };
      };
      if (owner === guest) readAll();
      else takeOver(store, owner, readAll);
    });
    return all.filter(isVerseRow).map(toVerseRow);
  }

  async put(rows: readonly VerseRow[]): Promise<void> {
    if (rows.length === 0) return;
    const factory = idb();
    if (factory == null) {
      const memory = IdbReadRows.#inMemory(this.#owner);
      for (const row of rows) {
        const have = memory.get(rowKey(row));
        if (have == null || have.ts <= row.ts) {
          memory.set(rowKey(row), toVerseRow(row));
        }
      }
      return;
    }
    await transaction(factory, "readwrite", (store) => {
      for (const row of rows) putNewest(store, this.#owner, row);
    });
  }

  async drop(rows: readonly VerseRow[]): Promise<void> {
    if (rows.length === 0) return;
    const factory = idb();
    if (factory == null) {
      const memory = IdbReadRows.#inMemory(this.#owner);
      for (const row of rows) {
        const have = memory.get(rowKey(row));
        if (have != null && have.ts <= row.ts) memory.delete(rowKey(row));
      }
      return;
    }
    await transaction(factory, "readwrite", (store) => {
      for (const row of rows) {
        const id = rowId(this.#owner, row);
        const request = store.get(id);
        request.onsuccess = () => {
          const have: unknown = request.result;
          if (isVerseRow(have) && have.ts <= row.ts) store.delete(id);
        };
      }
    });
  }

  async erase(): Promise<void> {
    IdbReadRows.#memory.delete(this.#owner);
    const factory = idb();
    if (factory == null) return;
    await transaction(factory, "readwrite", (store) => {
      store.delete(under(this.#owner));
    });
  }

  /** Deletes the rows of every owner (tests). */
  async clear(): Promise<void> {
    IdbReadRows.#memory.clear();
    const factory = idb();
    if (factory == null) return;
    await transaction(factory, "readwrite", (store) => {
      store.clear();
    });
  }

  static #inMemory(owner: OwnerKey): Map<string, VerseRow> {
    let rows = IdbReadRows.#memory.get(owner);
    if (rows == null) {
      rows = new Map();
      IdbReadRows.#memory.set(owner, rows);
    }
    return rows;
  }
}

/** Whether this browser holds rows of an account, whichever it is. It does not say whose, or which verses. */
export async function holdsAccountRows(): Promise<boolean> {
  const factory = idb();
  if (factory == null) return false;
  let held = false;
  await transaction(factory, "readonly", (store) => {
    const count = store.count(accountRows());
    count.onsuccess = () => {
      held = count.result > 0;
    };
  });
  return held;
}
