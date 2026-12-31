import { type Mark, type WeekGoal } from "./goal.ts";
import { browserStorage, type Marks, quietly } from "./sync/marks.ts";

/** An account's id, or null for the signed-out browser. */
export type Owner = string | null;

/**
 * The little this browser keeps about how a person wants to type: the mark they chose for Read, and the week's goal. It
 * is never sent. Every read and write names its owner, and one owner's entries are never given to another.
 */
export type KeptStore = {
  /** The chosen mark, with its number as it was when chosen. Null: none chosen. The same object until it changes. */
  mark(owner: Owner): Mark | null;
  chooseMark(owner: Owner, mark: Mark | null): void;
  /** The goal kept for that week (`weekOf`). Null: none yet. The same object until it changes. */
  goal(owner: Owner, week: string): WeekGoal | null;
  /** Keeps a week's goal. The first one kept for a week stays: a goal does not move inside its week. */
  keepGoal(owner: Owner, goal: WeekGoal): void;
  /** Takes everything of one owner out of this browser, at sign-out and when the account is deleted. */
  forget(owner: Owner): void;
  /** For `useSyncExternalStore`, with `() => keptStore.mark(owner)` as the snapshot. */
  subscribe(listener: () => void): () => void;
};

type Entry = { readonly mark: Mark | null; readonly goal: WeekGoal | null };

const none: Entry = { mark: null, goal: null };

/** One entry in the browser's local storage for each owner. An account's id cannot be taken for the signed-out one. */
const keptPrefix = "gutentype.kept.";

const keyOf = (owner: Owner) =>
  keptPrefix + (owner == null ? "signed-out" : `account.${owner}`);

function isMark(value: unknown): value is Mark {
  const mark = value as Partial<Mark> | null | undefined;
  return (
    (mark?.lever === "accuracy" || mark?.lever === "speed") &&
    Number.isFinite(mark.at) &&
    typeof mark.above === "boolean"
  );
}

function isGoal(value: unknown): value is WeekGoal {
  const goal = value as Partial<WeekGoal> | null | undefined;
  return (
    typeof goal?.week === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(goal.week) &&
    isMark(goal.mark) &&
    (goal.chapters === 1 || goal.chapters === 2)
  );
}

/** Anything that is not as this store writes it counts as not kept. */
function parse(raw: string | null): Entry {
  const kept = quietly(() =>
    JSON.parse(raw ?? "null"),
  ) as Partial<Entry> | null;
  return {
    mark: isMark(kept?.mark) ? kept.mark : null,
    goal: isGoal(kept?.goal) ? kept.goal : null,
  };
}

/** The value at hand where the new one says the same, so that a page is not drawn again for it. */
const same = <T>(now: T, next: T): T =>
  JSON.stringify(now) === JSON.stringify(next) ? now : next;

/**
 * `storage` is for tests; null keeps everything for as long as the page is open, and so does a browser that refuses to
 * store anything.
 */
export function createKeptStore(storage?: Storage | null): KeptStore {
  const marks = (): Marks | null =>
    storage === undefined ? quietly(browserStorage) : storage;
  const listeners = new Set<() => void>();
  /** `raw` is what the entry was read from or written as. Undefined: the browser did not store it. */
  const entries = new Map<string, Entry & { raw: string | null | undefined }>();
  const notify = () => {
    for (const listener of listeners) listener();
  };
  const read = (owner: Owner): Entry => {
    const key = keyOf(owner);
    const have = entries.get(key);
    if (have != null && have.raw === undefined) return have;
    // Read each time: another tab may have changed it.
    const raw = quietly(() => marks()?.getItem(key)) ?? null;
    if (have != null && have.raw === raw) return have;
    const { mark, goal } = parse(raw);
    const entry = {
      mark: same(have?.mark ?? null, mark),
      goal: same(have?.goal ?? null, goal),
      raw,
    };
    entries.set(key, entry);
    return entry;
  };
  const change = (owner: Owner, next: Partial<Entry>) => {
    const key = keyOf(owner);
    const { mark, goal } = { ...read(owner), ...next };
    const raw = JSON.stringify({ mark, goal });
    const stored = quietly(() => {
      const to = marks();
      to?.setItem(key, raw);
      return to != null;
    });
    entries.set(key, { mark, goal, raw: stored ? raw : undefined });
    notify();
  };
  const goal: KeptStore["goal"] = (owner, week) => {
    const kept = read(owner).goal;
    return kept?.week === week ? kept : null;
  };
  const elsewhere = ({ key }: StorageEvent) => {
    if (key == null || key.startsWith(keptPrefix)) notify();
  };
  return {
    mark: (owner) => read(owner).mark,
    chooseMark: (owner, mark) => change(owner, { mark }),
    goal,
    keepGoal(owner, next) {
      if (goal(owner, next.week) == null) change(owner, { goal: next });
    },
    forget(owner) {
      const key = keyOf(owner);
      const gone = quietly(() => {
        marks()?.removeItem(key);
        return true;
      });
      if (gone) entries.delete(key);
      else entries.set(key, { ...none, raw: undefined });
      notify();
    },
    subscribe(listener) {
      if (listeners.size === 0)
        globalThis.addEventListener?.("storage", elsewhere);
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0)
          globalThis.removeEventListener?.("storage", elsewhere);
      };
    },
  };
}

export const keptStore = createKeptStore();
