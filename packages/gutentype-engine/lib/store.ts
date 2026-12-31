import { plausiblePace } from "./pace.ts";
import {
  type CompactVerse,
  compactVerse,
  expandVerse,
  type TypedVerse,
} from "./record.ts";
import { keysAgreement } from "./sync/index.ts";
import { type NotKeptReason } from "./wire.ts";

/** Separate IndexedDB database. Read's per-verse progress rows must work on older builds. */
export const keysDbName = "gutentype-keystrokes";
export const keysStoreName = "verses";

export type KeysSnapshot = {
  readonly owner: string | null;
  /** Without the verses the account will never have, so that a score is worked out from the same ones everywhere. */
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
  /**
   * Whose record this browser shows. Verses typed signed out are held for the first account that signs in after them:
   * in its view at once, its own once it has agreed, and never in the view of another, or of nobody.
   */
  setOwner(owner: string | null): Promise<void>;
  /** This owner's local finishes that have not been sent yet, without those only held for it. */
  unsent(owner: string): Promise<readonly TypedVerse[]>;
  /**
   * The server dealt with these. It kept each one that `notKept` does not name by its finish time. One refused for the
   * clock stays unsent; one refused for another reason is not sent again.
   */
  markSent(
    owner: string,
    rows: readonly TypedVerse[],
    notKept?: ReadonlyMap<number, NotKeptReason>,
  ): Promise<void>;
  /** Merge server records only for the active owner and mark the merged finishes sent. */
  merge(owner: string, rows: readonly TypedVerse[]): Promise<void>;
  /**
   * Erases the account's own rows, whichever tab typed them. What is held for it stays, for when it signs in again.
   * If more of them than `shown`, the number the person was told, are not with the account, it erases nothing and
   * rejects with `KeysNotErased`.
   */
  clear(owner: string, shown?: number): Promise<void>;
  settled(): Promise<void>;
};

/**
 * The verses in this browser that the account does not have. Those typed faster than a person can type are left out: the
 * account never takes them, and nobody is asked about them.
 */
export type KeysMissing = {
  /** Still to be sent, those waiting for the clock included. */
  readonly unsent: number;
  /** Of those, the ones the server found too far ahead of its clock. */
  readonly clock: number;
  /** Refused for good. */
  readonly overlap: number;
  readonly text: number;
  readonly full: number;
};

/** How many verses an erase would lose. */
export const missingTotal = ({ unsent, overlap, text, full }: KeysMissing) =>
  unsent + overlap + text + full;

export class KeysNotErased extends Error {
  readonly missing: KeysMissing;
  constructor(missing: KeysMissing) {
    super("The account does not have every verse in this browser");
    this.missing = missing;
  }
}

/** The browser's own record, for whoever has to know what the account lacks. */
export type KeysLedger = KeysStore & {
  /** Reads what every tab wrote for this owner into this view, and counts what the account does not have. */
  missing(owner: string): Promise<KeysMissing>;
  /** As `unsent`, without the verses that wait for the clock: what the next sync can be expected to settle. */
  sendable(owner: string): Promise<readonly TypedVerse[]>;
};

// IndexedDB keys cannot be null. An account id is always a string.
const guest = 0;
const bindings = "bindings";
type Stored = CompactVerse & {
  owner: string | typeof guest;
  /** The server has dealt with it. It has the verse too, unless `notKept` says otherwise. */
  sent: boolean;
  /** Why the server did not keep it. A row with "clock" is still unsent. */
  notKept?: NotKeptReason;
  /** On a guest row: the account that signed in after it. It outlives a sign-out, and no other account gets the row. */
  heldFor?: string;
};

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

/** What to do with the store. `enough` ends the wait before the transaction is over, for one that has only read. */
type Run = (store: IDBObjectStore, enough: () => void) => void;

async function transaction(factory: IDBFactory, run: Run): Promise<void> {
  const db = await open(factory);
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([keysStoreName, bindings], "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      try {
        run(tx.objectStore(keysStoreName), resolve);
      } catch (err) {
        tx.abort();
        reject(err);
      }
    });
  } finally {
    db.close();
  }
}

/** Hold or move the guest rows and read the account inside one transaction, even with two tabs signing in. */
function read(
  store: IDBObjectStore,
  view: History,
  rows: Stored[],
  enough: () => void,
) {
  const { owner } = view;
  const index = store.index("owner");
  const own = new Map<number, Stored>();
  const request = index.getAll(owner ?? guest);
  request.onsuccess = () => {
    for (const row of request.result as Stored[]) {
      // Signed out, what is held for an account is not shown to whoever is at the browser now.
      if (owner == null && row.heldFor != null) continue;
      rows.push(row);
      own.set(row.finishedAt, row);
    }
    // Nothing is written then, and the end of the transaction waits for everything else that the page is reading.
    if (owner == null) enough();
  };
  if (owner == null) return;
  // A new binding after clear must be distinct even if the same person signs in again.
  const accounts = store.transaction.objectStore(bindings);
  const binding = accounts.get(owner);
  binding.onsuccess = () => {
    view.binding = binding.result ?? crypto.randomUUID();
    if (binding.result == null) accounts.put(view.binding, owner);
  };
  const guests = index.getAll(guest);
  guests.onsuccess = () => {
    for (const { heldFor, ...row } of guests.result as Stored[]) {
      if (heldFor != null && heldFor !== owner) continue;
      const there = own.get(row.finishedAt);
      // A different verse of the account's own has this finish time. It stays, and this one waits until it is gone.
      const taken = there != null && !sameVerse(there, row);
      if (!view.agreed || taken) {
        // Still a guest row: it is shown to this account, unless its place is taken, and not sent.
        const held = { ...row, heldFor: owner };
        if (heldFor == null) store.put(held);
        if (there == null) rows.push(held);
        continue;
      }
      store.delete([guest, row.finishedAt]);
      if (there != null) continue;
      const moved = { ...row, owner };
      store.put(moved);
      rows.push(moved);
    }
  };
}

/** The same typing of the same verse, and not only one with the same finish time. */
const sameVerse = <T extends CompactVerse | TypedVerse>(a: T, b: T) =>
  identity(a) === identity(b);

const identity = (row: CompactVerse | TypedVerse) =>
  JSON.stringify([
    row.pack,
    row.book,
    row.chapter,
    row.verse,
    row.finishedAt,
    row.touch,
    row.keys,
  ]);

type History = ReturnType<typeof historyOf>;

function historyOf(owner: string | null, agreed = false) {
  return {
    owner,
    agreed,
    binding: null as string | null,
    records: new Map<number, TypedVerse>(),
    sent: new Set<number>(),
    notKept: new Map<number, NotKeptReason>(),
    /** Finishes that are not the owner's until it agrees. */
    held: new Set<number>(),
  };
}

const refusedForGood = (reason: NotKeptReason | undefined) =>
  reason === "overlap" || reason === "text" || reason === "full"
    ? reason
    : null;

/** Adds stored rows to a view, and says whether that changed it. */
function take(view: History, rows: readonly Stored[]): boolean {
  let changed = false;
  for (const row of rows) {
    const time = row.finishedAt;
    if (!view.records.has(time)) {
      try {
        view.records.set(time, expandVerse(row));
      } catch {
        continue; // An unreadable entry cannot invalidate every other verse.
      }
      changed = true;
    }
    if (view.owner != null && row.owner === guest) view.held.add(time);
    if (view.sent.has(time)) continue; // The view can be ahead of storage that failed.
    if (row.sent) {
      view.sent.add(time);
      changed = true;
    }
    if (row.notKept !== view.notKept.get(time)) {
      if (row.notKept != null) view.notKept.set(time, row.notKept);
      else view.notKept.delete(time);
      changed = true;
    }
  }
  return changed;
}

/** What the account lacks: from the rows of every tab, and from the view where storage does not hold all of it. */
function count(rows: readonly Stored[], view: History | null): KeysMissing {
  const missing = { unsent: 0, clock: 0, overlap: 0, text: 0, full: 0 };
  const add = (
    verse: () => TypedVerse,
    sent: boolean,
    notKept: NotKeptReason | undefined,
  ) => {
    const refused = refusedForGood(notKept);
    if (sent && refused == null) return;
    try {
      if (!plausiblePace(verse())) return;
    } catch {
      // Not readable, and still not with the account.
    }
    missing[refused ?? "unsent"]++;
    if (notKept === "clock") missing.clock++;
  };
  const stored = new Set<number>();
  for (const row of rows) {
    const time = row.finishedAt;
    // Storage that failed can lack what the server said since.
    if (view?.sent.has(time)) continue;
    stored.add(time);
    add(() => expandVerse(row), row.sent, row.notKept);
  }
  for (const [time, verse] of view?.records ?? []) {
    if (stored.has(time) || view!.held.has(time)) continue;
    add(() => verse, view!.sent.has(time), view!.notKept.get(time));
  }
  return missing;
}

/** A tab's view. Only finishes and acknowledgements write rows, never a rewrite of the history. */
export function createKeysStore(factory?: IDBFactory | null): KeysLedger {
  const listeners = new Set<() => void>();
  const temporaryGuests = new Map<
    number,
    { verse: TypedVerse; first?: string }
  >();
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
  const save = async (run: Run, erase = false): Promise<boolean> => {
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
    [...current.records.values()]
      .filter(
        ({ finishedAt }) =>
          refusedForGood(current.notKept.get(finishedAt)) == null,
      )
      .sort((a, b) => a.finishedAt - b.finishedAt);
  /** What storage does not hold of this owner is only in this tab. */
  const onlyHere = (owner: string) =>
    snapshot.temporary && current.owner === owner ? current : null;

  // The check and the write must be atomic. A sync in another tab can outlive sign-out.
  // `late` runs in place of `run` when the account was erased here since the view was read. True: storage took it.
  async function write(
    view: History,
    run: (store: IDBObjectStore) => void,
    late?: (store: IDBObjectStore) => void,
  ): Promise<boolean> {
    const { owner, binding } = view;
    if (owner == null) return save(run);
    if (binding == null) return false;
    let expired = false;
    const saved = await save((store) => {
      const check = store.transaction.objectStore(bindings).get(owner);
      check.onsuccess = () => {
        expired = check.result !== binding;
        if (expired) late?.(store);
        else run(store);
      };
    });
    if (expired && current === view) void setOwner(null);
    return saved;
  }

  function setOwner(owner: string | null): Promise<void> {
    // openKeys has already run the arrival step. Acceptance can also change
    // while the same account is on the page, without another sign-in.
    let agreed = false;
    try {
      agreed = owner != null && keysAgreement.has(owner);
    } catch {
      // A failed lookup never grants access to guest typing.
    }
    if (started && current.owner === owner && current.agreed === agreed)
      return tail;
    started = true;
    const previous = current;
    const next = historyOf(owner, agreed);
    current = next;
    const ready = queue(async () => {
      const rows: Stored[] = [];
      if (await save((store, enough) => read(store, next, rows, enough)))
        take(next, rows);
      if (
        previous.owner === owner &&
        previous.binding === next.binding &&
        snapshot.temporary
      ) {
        // Preserve unsaved account finishes across an in-page consent change.
        for (const [time, verse] of previous.records)
          next.records.set(time, verse);
        for (const time of previous.sent) next.sent.add(time);
        for (const [time, reason] of previous.notKept)
          next.notKept.set(time, reason);
      }
      for (const [time, entry] of temporaryGuests) {
        if (owner != null) {
          entry.first ??= owner;
          if (entry.first !== owner) continue;
          const there = next.records.get(time);
          if (there != null && !sameVerse(there, entry.verse)) continue;
          if (agreed) temporaryGuests.delete(time);
          else next.held.add(time);
        } else if (entry.first != null) continue;
        next.records.set(time, entry.verse);
      }
      if (current === next) publish({ records: records(), pending: false });
    });
    // An agreement moves rows within one account's view, so nothing goes from it meanwhile.
    if (previous.owner !== owner)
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
    const put = (store: IDBObjectStore, owner: Stored["owner"]) => {
      const row: Stored = { ...compactVerse(verse), owner, sent: false };
      // The signed-out view does not show the rows held for an account, so one of them can have this finish time. It
      // stays, and this verse is kept as one that storage refused.
      if (owner === guest) store.add(row);
      else store.put(row);
    };
    void queue(async () => {
      let signedOut = owner == null;
      const saved = await write(
        target,
        (store) => put(store, owner ?? guest),
        (store) => {
          // Another tab signed out before this verse was finished, so it was typed signed out.
          signedOut = true;
          put(store, guest);
        },
      );
      if (signedOut && !saved) temporaryGuests.set(verse.finishedAt, { verse });
    });
    publish({ records: [...snapshot.records, verse] });
  }

  function received(
    owner: string,
    rows: readonly TypedVerse[],
    merge: boolean,
    notKept?: ReadonlyMap<number, NotKeptReason>,
  ) {
    const target = current;
    return queue(async () => {
      if (current !== target || owner !== target.owner) return;
      const changed: TypedVerse[] = [];
      let regroup = false;
      for (const row of rows) {
        const time = row.finishedAt;
        const reason = notKept?.get(time);
        if (target.sent.has(time)) continue;
        const here = target.records.get(time);
        if (here == null) {
          if (!merge) continue;
          target.records.set(time, row);
          regroup = true;
        } else if (merge && !sameVerse(here, row)) {
          continue; // The account has another verse with this finish time. This one is still to be sent, and refused.
        }
        if (reason === "clock" && target.notKept.get(time) === reason) continue;
        if (reason !== "clock") target.sent.add(time);
        if (reason != null) target.notKept.set(time, reason);
        else target.notKept.delete(time);
        if (refusedForGood(reason) != null) regroup = true;
        changed.push(target.records.get(time)!);
      }
      if (!changed.length) return;
      await write(target, (store) => {
        for (const verse of changed) {
          const reason = target.notKept.get(verse.finishedAt);
          store.put({
            ...compactVerse(verse),
            owner,
            sent: reason !== "clock",
            ...(reason != null && { notKept: reason }),
          });
        }
      });
      if (current === target) publish(regroup ? { records: records() } : {});
    });
  }

  async function unsent(owner: string) {
    await tail;
    return owner === current.owner
      ? snapshot.records.filter(
          ({ finishedAt }) =>
            !current.sent.has(finishedAt) && !current.held.has(finishedAt),
        )
      : [];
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
    unsent,
    sendable: async (owner) =>
      (await unsent(owner)).filter(
        ({ finishedAt }) => current.notKept.get(finishedAt) !== "clock",
      ),
    async missing(owner) {
      let missing = count([], null);
      await queue(async () => {
        const view = current;
        let rows: Stored[] = [];
        let binding: unknown;
        await save((store) => {
          store.transaction.objectStore(bindings).get(owner).onsuccess = (
            event,
          ) => {
            binding = (event.target as IDBRequest).result;
          };
          const request = store.index("owner").getAll(owner);
          request.onsuccess = () => {
            rows = request.result;
          };
        });
        missing = count(rows, onlyHere(owner));
        // Another tab can have signed out since this one opened the record.
        if (
          view === current &&
          view.owner === owner &&
          view.binding === binding &&
          take(view, rows)
        )
          publish({ records: records() });
      });
      return missing;
    },
    markSent: (owner, rows, notKept) => received(owner, rows, false, notKept),
    merge: (owner, rows) => received(owner, rows, true),
    async clear(owner, shown = 0) {
      const view = current.owner === owner ? current : null;
      const refused: KeysMissing[] = [];
      const erased = queue(async () => {
        const here = snapshot.temporary ? view : null;
        const lost = (rows: readonly Stored[]) => {
          const missing = count(rows, here);
          if (missingTotal(missing) > shown) refused.push(missing);
          return refused.length > 0;
        };
        // Counted and erased in one transaction, so no tab can add a verse in between.
        const stored = await save((store) => {
          const request = store.index("owner").getAll(owner);
          request.onsuccess = () => {
            const rows: Stored[] = request.result;
            if (lost(rows)) return;
            store.transaction.objectStore(bindings).delete(owner);
            for (const row of rows) store.delete([owner, row.finishedAt]);
          };
        }, true);
        if (!stored) lost([]);
        if (refused.length > 0 && view != null && current.owner == null) {
          current = view;
          publish({ owner, records: records(), pending: false });
        }
      });
      const hidden = view == null ? null : setOwner(null);
      await erased;
      await hidden;
      if (refused.length > 0) throw new KeysNotErased(refused[0]);
    },
    settled: () => tail,
  };
}

export const keysStore = createKeysStore();
