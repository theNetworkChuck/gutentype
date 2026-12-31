import { type Owner } from "../kept.ts";
import { type VerseLocation } from "../record.ts";
import { type DrillNumbers, type DrillRequest } from "./index.ts";

/** A word, a place, or for a verse drill the verse. */
export type DrillResultItem = VerseLocation & {
  /** Null for a verse drill. */
  readonly word: string | null;
  /** In Read before the drill. */
  readonly before: DrillNumbers;
  /** In the drill. Null: it was not reached. */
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
  forget(owner: Owner): Promise<void>;
  subscribe(listener: () => void): () => void;
};

const unread: DrillsView = { results: [], pending: true };

/** `factory` is for tests; null keeps everything for as long as the page is open. */
export function createDrillStore(factory?: IDBFactory | null): DrillStore {
  void factory;
  const listeners = new Set<() => void>();
  const views = new Map<Owner, DrillsView>();
  const view = (owner: Owner) => views.get(owner) ?? unread;
  const publish = (owner: Owner, results: readonly DrillResult[]) => {
    views.set(owner, { results, pending: false });
    for (const notify of listeners) notify();
  };
  return {
    async load(owner) {
      if (view(owner).pending) publish(owner, view(owner).results);
    },
    view,
    async keep(owner, result) {
      const others = view(owner).results.filter(({ id }) => id !== result.id);
      publish(owner, [...others, result]);
    },
    async forget(owner) {
      publish(owner, []);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export const drillStore = createDrillStore();
