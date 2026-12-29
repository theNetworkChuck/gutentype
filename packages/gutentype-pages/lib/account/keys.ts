import {
  agreeToKeys,
  eraseKeys,
  type KeysAccount,
  keysAgreement,
  keysStore,
  type KeysSyncResult,
  openKeys,
  settleKeys,
} from "@gutentype/engine";
import { type UserDetails } from "@keybr/pages-shared";

/** What the account page does with the keystroke record (ISC-167, ISC-168), so tests can watch it. */
export type KeysService = {
  /** Whose record this is, then the first sync. Sends nothing for a person who has not agreed. */
  readonly open: (account: KeysAccount) => Promise<KeysSyncResult>;
  readonly agreed: (userId: string) => boolean;
  /** The person read the sentence that names keystrokes and agreed. */
  readonly agree: (userId: string) => Promise<KeysSyncResult>;
  /** Before a sign-out: sends what is left and says whether the account has it all. */
  readonly settle: (userId: string) => Promise<"sent" | "unsent" | "refused">;
  /** Takes the record out of this browser; false when the browser did not let us. */
  readonly erase: (userId: string) => Promise<boolean>;
  /** The account is deleted: whoever signs in next is asked again. */
  readonly forget: (userId: string) => void;
};

export const keysService: KeysService = {
  open: (account) => openKeys(account, keysStore),
  agreed: keysAgreement.has,
  agree: (userId) => agreeToKeys(userId, keysStore),
  settle: (userId) => settleKeys(userId, keysStore),
  erase: (userId) => eraseKeys(userId, keysStore),
  forget: keysAgreement.forget,
};

export const keysAccount = (user: UserDetails): KeysAccount => ({
  id: user.id,
  email: user.email ?? undefined,
  google: user.externalId.some(({ provider }) => provider === "google"),
});

export const keysCopy = {
  /** For a person who agreed before the sentence named keystrokes. */
  askTitle: "Keep your keystrokes with your account",
  ask: "Your account would also store every key you press in Read, with its timing and whether it was right. Key timing like this can identify a person.",
  askNow:
    "Until you agree, they stay in this browser and your score is not ranked.",
  /** The same, under the card that asks about days and keystrokes together. */
  askBoth:
    "Your keystrokes in Read are not sent until then either, and your score is not ranked.",
  agree: "I agree",
  kept: "Every key you press in Read is kept too, with its timing and whether it was right.",
  unsent:
    "Some of your keystrokes in Read have not reached your account from this browser.",
  ifYouSignOut:
    "If you sign out now, they are removed from this browser and cannot be brought back. If you stay signed in, this browser keeps them and sends them when it can.",
  ifYouSignOutUnasked:
    "If you sign out now, they are removed from this browser and cannot be brought back. If you stay signed in, this browser keeps them, and sends them once you agree below.",
  eraseAgain:
    "This browser did not let us remove its copy of your keystrokes. We try again the next time you open this site here. To remove it now, clear this site's data in your browser's settings.",
} as const;
