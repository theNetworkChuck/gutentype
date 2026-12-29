/*
 * Who has agreed to the sentence that names every key pressed in Read (ISC-167). No keystroke record is sent for
 * anyone else. An agreement to the older sentence, which named only days, is kept under another name and never counts.
 *
 * The mark is in this browser, one per account, and nothing about it is stored on the server. An account that already
 * holds keystrokes needs no mark: only someone who agreed can have sent them, so a second browser does not ask again.
 * The challenge package has the same pattern for days; it reads this package, so nothing here can come from it.
 */
import { browserStorage, digest, type Marks, quietly } from "./marks.ts";

export type KeysAccount = {
  readonly id: string;
  readonly email?: string;
  /** Google is one of the ways this account signs in. */
  readonly google?: boolean;
};

/** Acceptance of the sentence naming keystrokes, independently of the older days agreement. */
export type KeysAgreement = {
  /**
   * The sentence was accepted on the sign-in form, in this browser. It counts for this attempt: for 15 minutes, once,
   * and only for the account with that address, or the Google account this tab comes back with.
   */
  onForm(attempt: { readonly email: string } | "google"): void;
  /** A page was loaded signed in as this person, or, with null, signed out. */
  arrived(account: KeysAccount | null): void;
  has(accountId: string): boolean;
  give(accountId: string): void;
  /** The account is deleted: a new one with the same address is asked again. */
  forget(accountId: string): void;
};

/** Set when the sentence is accepted on the form, before it is known whose account it will be. */
const formKey = "gutentype.keys-agreed";
const accountKey = (accountId: string) => `${formKey}.${accountId}`;

/** As long as a sign-in link works. */
const attemptMs = 15 * 60 * 1000;

/**
 * The marks in local storage. Where that is blocked they last until the page is left. An email attempt ends in another
 * tab, so it is in local storage too; one with Google ends in its own, so it is in that tab's session storage.
 */
export function browserKeysAgreement(
  storage: () => Marks | null = browserStorage,
  tab: () => Marks | null = () => globalThis.sessionStorage ?? null,
): KeysAgreement {
  const memory = new Set<string>();
  const remove = (marks: () => Marks | null, key: string): void => {
    quietly(() => marks()?.removeItem(key));
  };
  /** Whose attempt it was, unless it has run out. */
  const pending = (marks: () => Marks | null): string | null => {
    const text = quietly(() => marks()?.getItem(formKey));
    if (text == null) return null;
    const [at, who] = text.split(" ");
    const age = Date.now() - Number(at);
    if (age >= 0 && age <= attemptMs) return who ?? null;
    remove(marks, formKey);
    return null;
  };
  const give = (accountId: string): void => {
    memory.add(accountId);
    quietly(() => storage()?.setItem(accountKey(accountId), "1"));
  };
  return {
    onForm: (attempt) => {
      // A new attempt takes the place of one that was given up.
      remove(storage, formKey);
      remove(tab, formKey);
      const [marks, who] =
        attempt === "google"
          ? [tab, "google"]
          : [storage, digest(attempt.email)];
      quietly(() => marks()?.setItem(formKey, `${Date.now()} ${who}`));
    },
    arrived: (account) => {
      const google = pending(tab);
      remove(tab, formKey); // Back from Google, signed in or not.
      if (account == null) return;
      if (google != null && account.google === true) give(account.id);
      if (account.email != null && pending(storage) === digest(account.email)) {
        remove(storage, formKey);
        give(account.id);
      }
    },
    has: (accountId) =>
      memory.has(accountId) ||
      quietly(() => storage()?.getItem(accountKey(accountId))) != null,
    give,
    forget: (accountId) => {
      memory.delete(accountId);
      remove(storage, accountKey(accountId));
    },
  };
}

export const keysAgreement: KeysAgreement = browserKeysAgreement();
