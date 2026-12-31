import { type Owner } from "../kept.ts";
import { type VerseLocation } from "../record.ts";
import {
  type DrillNumbers,
  drillQuery,
  type DrillRequest,
  parseDrillQuery,
} from "./index.ts";

/** A word, a place, or for a verse drill the verse. */
export type DrillResultItem = VerseLocation & {
  /** Null for a verse drill. */
  readonly word: string | null;
  /** In Read before the drill. */
  readonly before: DrillNumbers;
  /** In the drill. Null: no typing of it could be timed or, in a drill left partway, it was not reached. */
  readonly drilled: DrillNumbers | null;
  readonly passed: boolean;
};

/** One drill, finished or left partway. Plain JSON. */
export type DrillResult = {
  /** `crypto.randomUUID()`. Keeping a result again under its id replaces it: a drill is kept as it goes. */
  readonly id: string;
  /** When it was last typed in, Unix milliseconds. */
  readonly at: number;
  readonly request: DrillRequest;
  /** False: it was left partway. */
  readonly finished: boolean;
  /** Finished, and everything in it passed. */
  readonly passed: boolean;
  readonly items: readonly DrillResultItem[];
};

export type DrillsView = {
  /** Oldest first. */
  readonly results: readonly DrillResult[];
  readonly pending: boolean;
};

/**
 * The drills done in this browser, never sent. Every read and write names its owner, and one owner's drills are never
 * given to another; those done signed out go to the first account that signs in, as verses do.
 */
export type DrillStore = {
  /** Reads an owner's drills from storage, and hands an account what was done signed out. */
  load(owner: Owner): Promise<void>;
  /** The same object until it changes, for `useSyncExternalStore`. Pending until `load` is done. */
  view(owner: Owner): DrillsView;
  /** In the view at once, then in storage. It never throws: a browser that refuses storage keeps it for the page. */
  keep(owner: Owner, result: DrillResult): Promise<void>;
  /** Takes every drill of one owner out of this browser, at sign-out and when the account is deleted. */
  /** Rejects when the browser did not let us, so that the page can say so. No other owner's drills are touched. */
  forget(owner: Owner): Promise<void>;
  subscribe(listener: () => void): () => void;
};

/** A database of its own. Every row has its owner, as Read's rows have. */
export const drillsDbName = "gutentype-drills";
export const drillsStoreName = "drills";

// IndexedDB keys cannot be null. An account id is always a string.
const guest = 0;
type OwnerKey = string | typeof guest;
type Stored = DrillResult & { readonly owner: OwnerKey };

const keyOf = (owner: Owner): OwnerKey => owner ?? guest;
/** Every row of one owner: an array sorts after any string. */
const rowsOf = (owner: OwnerKey) =>
  IDBKeyRange.bound([owner], [owner, []] as IDBValidKey);

function open(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(drillsDbName, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(drillsStoreName, {
        keyPath: ["owner", "id"],
      });
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Drill storage blocked"));
  });
}

async function transaction(
  factory: IDBFactory,
  run: (store: IDBObjectStore) => void,
): Promise<void> {
  const db = await open(factory);
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(drillsStoreName, "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      run(tx.objectStore(drillsStoreName));
    });
  } finally {
    db.close();
  }
}

/** What an owner has. An account first takes over what was done signed out, in one transaction for two tabs signing in. */
async function read(
  factory: IDBFactory,
  owner: OwnerKey,
): Promise<DrillResult[]> {
  let rows: unknown[] = [];
  await transaction(factory, (store) => {
    const readAll = () => {
      const all = store.getAll(rowsOf(owner));
      all.onsuccess = () => {
        rows = all.result;
      };
    };
    if (owner === guest) {
      readAll();
      return;
    }
    const guests = store.getAll(rowsOf(guest));
    guests.onsuccess = () => {
      for (const row of guests.result as Stored[]) store.put({ ...row, owner });
      store.delete(rowsOf(guest)).onsuccess = readAll;
    };
  });
  return rows.flatMap((row) => toResult(row) ?? []);
}

const isNumbers = (value: unknown): value is DrillNumbers => {
  const { speed, misses } = (value ?? {}) as DrillNumbers;
  return Number.isFinite(speed) && Number.isFinite(misses);
};

const isItem = (value: unknown): value is DrillResultItem => {
  const item = (value ?? {}) as DrillResultItem;
  return (
    typeof item.pack === "string" &&
    typeof item.book === "string" &&
    Number.isSafeInteger(item.chapter) &&
    Number.isSafeInteger(item.verse) &&
    (item.word == null || typeof item.word === "string") &&
    isNumbers(item.before) &&
    (item.drilled == null || isNumbers(item.drilled)) &&
    typeof item.passed === "boolean"
  );
};

/** A stored row without its owner. Null for one that cannot be read, which does not take the others with it. */
function toResult(value: unknown): DrillResult | null {
  const { id, at, request, finished, passed, items } = (value ??
    {}) as DrillResult;
  if (
    typeof id !== "string" ||
    !Number.isFinite(at) ||
    typeof finished !== "boolean" ||
    typeof passed !== "boolean" ||
    !Array.isArray(items) ||
    !items.every(isItem) ||
    !isRequest(request)
  )
    return null;
  return { id, at, request, finished, passed, items };
}

/** One that has an address is one that a page can open again. */
function isRequest(value: unknown): value is DrillRequest {
  try {
    const query = drillQuery(value as DrillRequest);
    return parseDrillQuery(new URLSearchParams(query)) != null;
  } catch {
    return false;
  }
}

/** Each drill once, as it was last kept, oldest first. Of two alike the later in the list stays. */
function merged(results: readonly DrillResult[]): readonly DrillResult[] {
  const byId = new Map<string, DrillResult>();
  for (const result of results) {
    if (result.at >= (byId.get(result.id)?.at ?? -Infinity))
      byId.set(result.id, result);
  }
  return [...byId.values()].sort((a, b) => a.at - b.at);
}

const unread: DrillsView = { results: [], pending: true };

/** `factory` is for tests; null keeps everything for as long as the page is open. */
export function createDrillStore(factory?: IDBFactory | null): DrillStore {
  const listeners = new Set<() => void>();
  const views = new Map<Owner, DrillsView>();
  const view = (owner: Owner) => views.get(owner) ?? unread;
  const publish = (owner: Owner, next: DrillsView) => {
    const { results, pending } = view(owner);
    if (
      pending === next.pending &&
      results.length === next.results.length &&
      results.every((result, i) => result === next.results[i])
    )
      return;
    views.set(owner, next);
    for (const notify of listeners) notify();
  };
  /** Null where there is no storage. Some private modes throw on the way to it. */
  const storage = (): IDBFactory | null => {
    try {
      return factory === undefined ? (globalThis.indexedDB ?? null) : factory;
    } catch {
      return null;
    }
  };
  // One after the other, so that nothing written before an owner is forgotten lands after it.
  let tail: Promise<unknown> = Promise.resolve();
  const queue = (run: () => Promise<void>): Promise<void> => {
    const result = tail.then(run);
    tail = result.catch(() => {});
    return result;
  };
  return {
    load: (owner) =>
      queue(async () => {
        const db = storage();
        let stored: readonly DrillResult[] = [];
        try {
          if (db != null) stored = await read(db, keyOf(owner));
        } catch {
          // Storage that refuses leaves what this page has.
        }
        let guests: readonly DrillResult[] = [];
        if (owner != null && views.has(null)) {
          guests = view(null).results;
          publish(null, { results: [], pending: view(null).pending });
        }
        const results = merged([...stored, ...guests, ...view(owner).results]);
        publish(owner, { results, pending: false });
      }),
    view,
    keep(owner, result) {
      const { results, pending } = view(owner);
      const others = results.filter(({ id }) => id !== result.id);
      publish(owner, { results: [...others, result], pending });
      return queue(async () => {
        const db = storage();
        if (db == null) return;
        const row: Stored = { ...result, owner: keyOf(owner) };
        await transaction(db, (store) => store.put(row));
      }).catch(() => {});
    },
    forget(owner) {
      const none = () => publish(owner, { results: [], pending: false });
      none();
      return queue(async () => {
        none(); // A load that was still on its way has brought them back.
        const db = storage();
        if (db == null) return;
        await transaction(db, (store) => store.delete(rowsOf(keyOf(owner))));
      });
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export const drillStore = createDrillStore();
