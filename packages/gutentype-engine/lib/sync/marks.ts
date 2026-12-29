/* The small notes the sync keeps in this browser's local storage. None of them holds a keystroke or an address. */

export type Marks = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export const browserStorage = (): Marks | null =>
  globalThis.localStorage ?? null;

/** Blocked storage (some private modes) throws on access; full storage on writing. */
export function quietly<T>(act: () => T): T | null {
  try {
    return act();
  } catch {
    return null;
  }
}

/** An attempt is tied to its address without the address being kept in the browser. */
export function digest(email: string): string {
  let hash = 0x811c9dc5;
  for (const char of email.trim().toLowerCase()) {
    hash = Math.imul(hash ^ char.codePointAt(0)!, 0x01000193);
  }
  return (hash >>> 0).toString(16);
}

const read = (key: string): unknown =>
  quietly(() => JSON.parse(browserStorage()?.getItem(key) ?? "null"));

const write = (key: string, value: unknown): void => {
  quietly(() => browserStorage()?.setItem(key, JSON.stringify(value)));
};

const remove = (key: string): void => {
  quietly(() => browserStorage()?.removeItem(key));
};

/** How far the account's record has been read here, and when it was last read from its start. */
export type Pulled = { readonly after: string; readonly full: number };

const pulledKey = (accountId: string, pack: string) =>
  `gutentype.keys-pulled.${accountId}.${pack}`;

export const pulledMarks = {
  get(accountId: string, pack: string): Pulled | null {
    const mark = read(pulledKey(accountId, pack)) as Partial<Pulled> | null;
    return typeof mark?.after === "string" && typeof mark.full === "number"
      ? { after: mark.after, full: mark.full }
      : null;
  },
  set(accountId: string, pack: string, mark: Pulled): void {
    write(pulledKey(accountId, pack), mark);
  },
  remove(accountId: string, pack: string): void {
    remove(pulledKey(accountId, pack));
  },
};

/**
 * The accounts whose record this browser was told to erase and has not been seen to: noted before the erase, crossed
 * off after it, and erased when a page next opens the record.
 */
const eraseKey = "gutentype.keys-erase";

export const eraseMarks = {
  list(): string[] {
    const ids = read(eraseKey);
    return Array.isArray(ids)
      ? ids.filter((id) => typeof id === "string" && id !== "")
      : [];
  },
  add(accountId: string): void {
    write(eraseKey, [...new Set([...eraseMarks.list(), accountId])]);
  },
  remove(accountId: string): void {
    const ids = eraseMarks.list().filter((id) => id !== accountId);
    if (ids.length > 0) write(eraseKey, ids);
    else remove(eraseKey);
  },
};
