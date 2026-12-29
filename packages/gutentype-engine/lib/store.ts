import { type TypedVerse } from "./record.ts";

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

// Stub for 4c. Stable for useSyncExternalStore and safe to import on the server.
const empty: KeysSnapshot = {
  owner: null,
  records: [],
  pending: false,
  temporary: false,
};
export const keysStore: KeysStore = {
  load: async () => {},
  getSnapshot: () => empty,
  subscribe: () => () => {},
  record: () => {},
  setOwner: async () => {},
  unsent: async () => [],
  markSent: async () => {},
  merge: async () => {},
  clear: async () => {},
  settled: async () => {},
};
