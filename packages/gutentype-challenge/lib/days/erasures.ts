/*
 * The accounts whose days this browser was told to erase and has not been seen to: noted before the erase and crossed
 * off after it. What is left here when a page loads is erased before anything is shown.
 */

const key = "gutentype.days-erase";

export type Erasures = {
  list(): string[];
  add(accountId: string): void;
  remove(accountId: string): void;
};

export function browserErasures(
  storage: () => Pick<Storage, "getItem" | "setItem" | "removeItem"> = () =>
    globalThis.localStorage,
): Erasures {
  /** What could not be written down: the page still tries again for as long as it is open. */
  let memory: readonly string[] = [];
  const list = (): string[] => {
    try {
      const ids: unknown = JSON.parse(storage().getItem(key) ?? "[]");
      if (Array.isArray(ids)) {
        return [...memory, ...ids].filter(
          (id) => typeof id === "string" && id !== "",
        );
      }
    } catch {
      // Blocked, or not what was written here.
    }
    return [...memory];
  };
  const write = (ids: readonly string[]): void => {
    memory = [];
    try {
      if (ids.length > 0) storage().setItem(key, JSON.stringify(ids));
      else storage().removeItem(key);
    } catch {
      memory = ids;
    }
  };
  return {
    list,
    add: (accountId) => {
      write([...new Set([...list(), accountId])]);
    },
    remove: (accountId) => {
      write(list().filter((id) => id !== accountId));
    },
  };
}
