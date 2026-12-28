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

/** As long as a sign-in link works. */
const attemptMs = 15 * 60 * 1000;

/** The door a person took after accepting the sentence: a link to this address, or Google. */
export type SignInAttempt = { readonly email: string } | "google";

/** The person signed in, with what tells whether an attempt was theirs. */
export type SignedInAccount = {
  readonly id: string;
  readonly email?: string;
  /** Google is one of the ways this account signs in. */
  readonly google?: boolean;
};

export type Agreement = {
  /**
   * The sentence was accepted on the sign-in form, in this browser. It counts for this attempt: for 15 minutes, once,
   * and only for the account with that address, or the Google account this tab comes back with.
   */
  onForm(attempt: SignInAttempt): void;
  /** A page was loaded signed in as this person, or, with null, signed out. */
  arrived(account: SignedInAccount | null): void;
  has(accountId: string): boolean;
  give(accountId: string): void;
  /** The account is deleted: a new one with the same address is asked again. */
  forget(accountId: string): void;
};

type Marks = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** An attempt is tied to its address without the address being kept in the browser. */
function digest(email: string): string {
  let hash = 0x811c9dc5;
  for (const char of email.trim().toLowerCase()) {
    hash = Math.imul(hash ^ char.codePointAt(0)!, 0x01000193);
  }
  return (hash >>> 0).toString(16);
}

/**
 * The marks in local storage. Where that is blocked they last until the page is left, and the sentence shows again. An
 * email attempt ends in another tab, so it is in local storage too; one with Google ends in its own, so it is in that
 * tab's session storage and no other tab can take it.
 */
export function browserAgreement(
  storage: () => Marks | null = () => globalThis.localStorage ?? null,
  tab: () => Marks | null = () => globalThis.sessionStorage ?? null,
): Agreement {
  const memory = new Set<string>();
  const attempt = <T>(act: () => T): T | null => {
    try {
      return act();
    } catch {
      return null; // Blocked storage (some private modes) throws on access; full storage on writing.
    }
  };
  const remove = (marks: () => Marks | null, key: string): void => {
    attempt(() => marks()?.removeItem(key));
  };
  /** The digest an attempt that has not run out was made with. */
  const pending = (marks: () => Marks | null): string | null => {
    const text = attempt(() => marks()?.getItem(formKey));
    if (text == null) return null;
    const [at, who] = text.split(" ");
    const age = Date.now() - Number(at);
    if (age >= 0 && age <= attemptMs) return who ?? "";
    remove(marks, formKey);
    return null;
  };
  const give = (accountId: string): void => {
    memory.add(accountKey(accountId));
    attempt(() => storage()?.setItem(accountKey(accountId), "1"));
  };
  return {
    onForm: (door) => {
      // A new attempt takes the place of one that was given up.
      remove(storage, formKey);
      remove(tab, formKey);
      const [marks, who] =
        door === "google" ? [tab, "google"] : [storage, digest(door.email)];
      attempt(() => marks()?.setItem(formKey, `${Date.now()} ${who}`));
    },
    arrived: (account) => {
      const google = pending(tab);
      remove(tab, formKey); // Back from Google, signed in or not.
      if (account == null) return;
      const email = pending(storage);
      if (google != null && account.google === true) give(account.id);
      if (
        email != null &&
        account.email != null &&
        email === digest(account.email)
      ) {
        remove(storage, formKey);
        give(account.id);
      }
    },
    has: (accountId) => {
      const key = accountKey(accountId);
      return memory.has(key) || attempt(() => storage()?.getItem(key)) != null;
    },
    give,
    forget: (accountId) => {
      memory.delete(accountKey(accountId));
      remove(storage, accountKey(accountId));
    },
  };
}

export const daysAgreement: Agreement = browserAgreement();
