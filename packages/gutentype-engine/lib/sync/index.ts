import { type KeysStore } from "../store.ts";

/** Acceptance of the sentence naming keystrokes, independently of the older days agreement. */
export type KeysAgreement = {
  onForm(attempt: { readonly email: string } | "google"): void;
  arrived(
    account: {
      readonly id: string;
      readonly email?: string;
      readonly google?: boolean;
    } | null,
  ): void;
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

// Stub for 4g. The account copy is never contacted while signed out.
export async function syncKeys(
  accountId: string | null,
  store: KeysStore,
): Promise<KeysSyncResult> {
  if (accountId == null) return "signed-out";
  if (!keysAgreement.has(accountId)) return "consent-required";
  return "unavailable";
}
