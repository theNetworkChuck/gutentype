/*
 * Who has agreed to the sentence that names days and minutes (ISC-131). No day record is sent for anyone else.
 *
 * Nothing new is stored about a person on the server for this. The mark is in this browser, one per account. An
 * account that already holds day records needs no mark: only someone who agreed can have sent them, so a second
 * browser does not ask again.
 */

/** Set when the sentence is accepted on the sign-in form, before it is known whose account it will be. */
const formKey = "gutentype.days-agreed";
const accountKey = (accountId: string) => `${formKey}.${accountId}`;

export type Agreement = {
  /** The sentence was accepted on the sign-in form, in this browser. The next account to sign in here is theirs. */
  onForm(): void;
  has(accountId: string): boolean;
  give(accountId: string): void;
  /** The account is deleted: a new one with the same address is asked again. */
  forget(accountId: string): void;
};

function browserStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null; // Blocked storage (some private modes) throws on access.
  }
}

/** The marks in local storage. Where that is blocked they last until the page is left, and the sentence shows again. */
export function browserAgreement(
  storage: () => Pick<
    Storage,
    "getItem" | "setItem" | "removeItem"
  > | null = browserStorage,
): Agreement {
  const memory = new Set<string>();
  const read = (key: string): boolean => {
    try {
      return memory.has(key) || storage()?.getItem(key) != null;
    } catch {
      return memory.has(key);
    }
  };
  const write = (key: string): void => {
    memory.add(key);
    try {
      storage()?.setItem(key, "1");
    } catch {
      // Full or blocked: the mark in memory serves this page.
    }
  };
  const remove = (key: string): void => {
    memory.delete(key);
    try {
      storage()?.removeItem(key);
    } catch {
      // Nothing was kept.
    }
  };
  return {
    onForm: () => {
      write(formKey);
    },
    has: (accountId) => {
      if (read(formKey)) {
        remove(formKey);
        write(accountKey(accountId));
      }
      return read(accountKey(accountId));
    },
    give: (accountId) => {
      write(accountKey(accountId));
    },
    forget: (accountId) => {
      remove(accountKey(accountId));
    },
  };
}

export const daysAgreement: Agreement = browserAgreement();
