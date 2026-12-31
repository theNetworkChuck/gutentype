import { type Mark, type WeekGoal } from "./goal.ts";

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

type Entry = { mark: Mark | null; goal: WeekGoal | null };

/** `storage` is for tests; null keeps everything for as long as the page is open. */
export function createKeptStore(storage?: Storage | null): KeptStore {
  void storage;
  const listeners = new Set<() => void>();
  const entries = new Map<Owner, Entry>();
  const change = (owner: Owner, next: Partial<Entry>) => {
    entries.set(owner, {
      ...(entries.get(owner) ?? { mark: null, goal: null }),
      ...next,
    });
    for (const notify of listeners) notify();
  };
  const goal: KeptStore["goal"] = (owner, week) => {
    const kept = entries.get(owner)?.goal ?? null;
    return kept?.week === week ? kept : null;
  };
  return {
    mark: (owner) => entries.get(owner)?.mark ?? null,
    chooseMark: (owner, mark) => change(owner, { mark }),
    goal,
    keepGoal(owner, next) {
      if (goal(owner, next.week) == null) change(owner, { goal: next });
    },
    forget(owner) {
      entries.delete(owner);
      for (const notify of listeners) notify();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export const keptStore = createKeptStore();
