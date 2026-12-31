import { servedAttribute } from "@gutentype/challenge/lib/served.ts";
import { Pack } from "@gutentype/content";
import { getPageData, PageDataContext } from "@keybr/pages-shared";
import { useContext, useEffect, useSyncExternalStore } from "react";
import { IdbReadRows, type LocalReadRows, type ReadOwner } from "./local.ts";
import { HttpReadRows, type RemoteReadRows } from "./remote.ts";
import { mergeRows, rowKey, toVerseRow, type VerseRow } from "./rows.ts";

export type ReadProgressView = {
  readonly rows: readonly VerseRow[];
  /** Until this browser and, signed in, the account have answered: `rows` may be only some of them. */
  readonly loading: boolean;
  /** The account did not answer: `rows` are what this browser holds. `retry` asks again. */
  readonly failed?: boolean;
};

export type ReadProgressOptions = {
  /** This browser's rows of one owner. */
  readonly local?: (owner: ReadOwner) => LocalReadRows;
  /** The server's rows of one account. */
  readonly remote?: (owner: string) => RemoteReadRows;
  /** The account the page was made for, or null signed out: then nothing is ever sent (ISC-63). */
  readonly owner?: () => ReadOwner;
  /** What the server wrote on the page of a signed-in person. */
  readonly served?: string | null;
};

type PackState = {
  readonly rows: Map<string, VerseRow>;
  view: ReadProgressView;
  local: Promise<void> | null;
  loaded: Promise<void> | null;
};

/** Everything of one owner. What is still under way when the owner changes ends in here, and is not shown. */
type Session = {
  readonly owner: ReadOwner;
  readonly local: LocalReadRows;
  /** None signed out. */
  readonly remote: RemoteReadRows | null;
  readonly packs: Map<string, PackState>;
};

/** The account the page was made for, or null; the server only makes a session after consent (CONTRACTS § 2). */
export function pageOwner(): ReadOwner {
  try {
    return getPageData()?.user?.id ?? null;
  } catch {
    return null;
  }
}

export const isSignedIn = (): boolean => pageOwner() != null;

/** Read as this module loads, before the app takes the server's page away. */
function servedOnPage(): string | null {
  return typeof document === "undefined"
    ? null
    : (document
        .querySelector(`[${servedAttribute}]`)
        ?.getAttribute(servedAttribute) ?? null);
}

async function quiet<T>(fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch {
    return null;
  }
}

/** The rows of `rows` that `others` lacks, or has an older one of. */
function newerThan(
  rows: Iterable<VerseRow>,
  others: Iterable<VerseRow>,
): VerseRow[] {
  const times = new Map<string, number>();
  for (const row of others) times.set(rowKey(row), row.ts);
  return [...rows].filter((row) => {
    const ts = times.get(rowKey(row));
    return ts == null || ts < row.ts;
  });
}

/**
 * Read progress for every pack: the rows in memory (what the pages render), mirrored to IndexedDB, and, only while
 * signed in, to the account. All of it belongs to one owner, the account the page was made for or nobody (ISC-205). A
 * finished verse is in memory the moment it is recorded (ISC-15); storage and the network follow without blocking
 * typing and fail quietly, except that a view says when the account could not be read.
 */
export class ReadProgressStore {
  readonly #local: (owner: ReadOwner) => LocalReadRows;
  readonly #remote: (owner: string) => RemoteReadRows;
  readonly #owner: () => ReadOwner;
  readonly #served: string | null;
  readonly #listeners = new Set<() => void>();
  readonly #pending = new Set<Promise<unknown>>();
  #current: Session | null = null;

  constructor({
    local = (owner) => new IdbReadRows(owner),
    remote = (owner) => new HttpReadRows(owner),
    owner = pageOwner,
    served = servedOnPage(),
  }: ReadProgressOptions = {}) {
    this.#local = local;
    this.#remote = remote;
    this.#owner = owner;
    this.#served = served;
  }

  /** Of whoever the page is for now. Another person starts with none of the last one's rows. */
  #session(): Session {
    const owner = this.#owner();
    if (this.#current == null || this.#current.owner !== owner) {
      this.#current = {
        owner,
        local: this.#local(owner),
        remote: owner == null ? null : this.#remote(owner),
        packs: new Map(),
      };
    }
    return this.#current;
  }

  #state({ packs }: Session, pack: string): PackState {
    let state = packs.get(pack);
    if (state == null) {
      state = {
        rows: new Map(),
        view: { rows: [], loading: true },
        local: null,
        loaded: null,
      };
      packs.set(pack, state);
    }
    return state;
  }

  #track<T>(promise: Promise<T>): Promise<T> {
    this.#pending.add(promise);
    void promise.finally(() => this.#pending.delete(promise));
    return promise;
  }

  #merge(session: Session, pack: string, rows: readonly VerseRow[]): void {
    const state = this.#state(session, pack);
    let changed = false;
    for (const row of rows) {
      if (row.pack !== pack) continue;
      const key = rowKey(row);
      const have = state.rows.get(key);
      if (have == null || row.ts > have.ts) {
        state.rows.set(key, row);
        changed = true;
      }
    }
    if (changed) {
      state.view = { ...state.view, rows: [...state.rows.values()] };
      this.#emit();
    }
  }

  #answered(session: Session, pack: string, failed: boolean): void {
    const state = this.#state(session, pack);
    if (state.view.loading || state.view.failed !== failed) {
      state.view = { ...state.view, loading: false, failed };
      this.#emit();
    }
  }

  #emit(): void {
    for (const listener of this.#listeners) listener();
  }

  #loadLocal(session: Session, pack: string): Promise<void> {
    const state = this.#state(session, pack);
    state.local ??= this.#track(
      (async () => {
        const rows = await quiet(() => session.local.read(pack));
        if (rows != null) this.#merge(session, pack, rows);
      })(),
    );
    return state.local;
  }

  /** Reads this browser's rows, then (signed in) merges the account's. Idempotent per pack. */
  load(pack: string): Promise<void> {
    const session = this.#session();
    const state = this.#state(session, pack);
    state.loaded ??= this.#track(
      (async () => {
        if (state.view.failed) {
          state.view = { ...state.view, loading: true, failed: false };
          this.#emit();
        }
        await this.#loadLocal(session, pack);
        if (session.remote != null) await this.#sync(session, pack);
        else this.#answered(session, pack, false);
      })(),
    );
    return state.loaded;
  }

  /** Reads again every pack whose account rows could not be read. */
  retry(): void {
    for (const [pack, state] of this.#session().packs) {
      if (state.view.failed) {
        state.loaded = null;
        void this.load(pack);
      }
    }
  }

  /** The server's own count of the signed-in person's verses, for until the account's rows are here. */
  served(): string | null {
    return this.#owner() != null ? this.#served : null;
  }

  /**
   * Signed in only: GET the account's rows, merge (newest ts wins), keep the account's newer rows locally, and PUT
   * the rows the account does not have yet. Signed out it does nothing at all.
   */
  async sync(pack: string): Promise<void> {
    await this.#track(this.#sync(this.#session(), pack));
  }

  async #sync(session: Session, pack: string): Promise<void> {
    const { local, remote } = session;
    if (remote == null) return;
    await this.#loadLocal(session, pack);
    const state = this.#state(session, pack);
    const theirs = await quiet(() => remote.get(pack));
    if (theirs == null) {
      // Rows read before stay what they are.
      if (state.view.loading) this.#answered(session, pack, true);
      return;
    }
    const toSend = newerThan(state.rows.values(), theirs);
    const toKeep = newerThan(theirs, state.rows.values());
    this.#merge(session, pack, toKeep);
    this.#answered(session, pack, false); // The rows are all here; keeping and sending them holds nobody up.
    await Promise.all([
      this.#track(quiet(() => local.put(toKeep))),
      toSend.length > 0 ? this.#track(quiet(() => remote.put(toSend))) : null,
    ]);
  }

  /** A finished verse: in memory now, then IndexedDB, then (signed in) the account. */
  record(row: VerseRow): void {
    const session = this.#session();
    const { local, remote } = session;
    const clean = toVerseRow(row);
    this.#merge(session, clean.pack, [clean]);
    this.#track(quiet(() => local.put([clean])));
    if (remote != null) {
      this.#track(quiet(() => remote.put([clean])));
    }
  }

  /**
   * As this account signs out: sends what the server lacks, whichever tab typed it, and takes the rows the server has
   * out of this browser. The rest stays under its owner, shown to nobody else, for when that account signs in again.
   */
  async leave(owner: string): Promise<void> {
    const session = this.#session();
    const { local, remote, packs } = session;
    if (remote == null || session.owner !== owner) return;
    await this.settled();
    await Promise.all(
      [...Pack.ALL].map(async ({ id }) => {
        const rows = mergeRows((await quiet(() => local.read(id))) ?? [], [
          ...(packs.get(id)?.rows.values() ?? []),
        ]);
        if (rows.length === 0) return;
        const theirs = await quiet(() => remote.get(id));
        if (theirs == null) return;
        const lacking = newerThan(rows, theirs);
        const sent =
          lacking.length === 0 ||
          (await quiet(() => remote.put(lacking))) === true;
        await quiet(() => local.drop(sent ? rows : theirs));
      }),
    );
  }

  /** Takes every row of a deleted account out of this browser. False when the browser did not let us. */
  async erase(owner: string): Promise<boolean> {
    await this.settled();
    const erased = await quiet(async () => {
      await this.#local(owner).erase();
      return true;
    });
    return erased === true;
  }

  rows(pack: string): readonly VerseRow[] {
    return this.view(pack).rows;
  }

  view(pack: string): ReadProgressView {
    return this.#state(this.#session(), pack).view;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  /** Resolves once every storage and network write started so far has finished. */
  async settled(): Promise<void> {
    while (this.#pending.size > 0) {
      await Promise.allSettled([...this.#pending]);
    }
  }
}

/** The page's one progress store. */
export const readProgress = new ReadProgressStore();

/** The active pack's rows, live: every component reading them re-renders when a verse is finished. */
export function useReadProgress(pack: Pack): ReadProgressView {
  useContext(PageDataContext); // Re-render under a new page data (sign-in).
  useEffect(() => {
    void readProgress.load(pack.id);
  }, [pack]);
  const view = () => readProgress.view(pack.id);
  return useSyncExternalStore(readProgress.subscribe, view, view);
}

/**
 * The first-sign-in merge, called by the account page once a session exists: for every pack, GET the account's
 * rows, merge them in, and PUT the local-only ones. Signed out it returns at once and sends nothing.
 */
export async function syncReadProgress(): Promise<void> {
  if (!isSignedIn()) return;
  await Promise.all(Pack.ALL.map((pack) => readProgress.sync(pack.id)));
  await readProgress.settled();
}
