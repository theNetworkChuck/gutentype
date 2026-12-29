import { type KeysStore } from "../store.ts";

export type KeysAccount = {
  readonly id: string;
  readonly email?: string;
  readonly google?: boolean;
};

/** Acceptance of the sentence naming keystrokes, independently of the older days agreement. */
export type KeysAgreement = {
  onForm(attempt: { readonly email: string } | "google"): void;
  arrived(account: KeysAccount | null): void;
  has(accountId: string): boolean;
  give(accountId: string): void;
  forget(accountId: string): void;
};

// Stub for 4g. Nothing can be uploaded on an old agreement.
export const keysAgreement: KeysAgreement = {
  onForm: () => {},
  arrived: () => {},
  has: () => false,
  give: () => {},
  forget: () => {},
};

export type KeysSyncResult =
  "signed-out" | "consent-required" | "synced" | "refused" | "unavailable";

/**
 * Stub for 4g. The readout hook opens the record on any page. Run the agreement's
 * arrival step, await setOwner, then call syncKeys. After each finished verse
 * Read calls syncKeys directly.
 */
export async function openKeys(
  account: KeysAccount | null,
  store: KeysStore,
): Promise<KeysSyncResult> {
  keysAgreement.arrived(account);
  const owner = account?.id ?? null;
  await store.setOwner(owner);
  return syncKeys(owner, store);
}

// Stub for 4g. The account copy is never contacted while signed out.
export async function syncKeys(
  accountId: string | null,
  store: KeysStore,
): Promise<KeysSyncResult> {
  if (accountId == null) return "signed-out";
  if (!keysAgreement.has(accountId)) return "consent-required";
  return "unavailable";
}
