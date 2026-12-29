import {
  agreeToKeys,
  eraseKeys,
  type KeysAccount,
  keysAgreement,
  keysMaximum,
  type KeysMissing,
  keysStore,
  type KeysSyncResult,
  missingTotal,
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
  /** The verses in this browser, whichever tab typed them, that the account does not have. Sends nothing. */
  readonly missing: (userId: string) => Promise<KeysMissing>;
  /** Before a sign-out: sends what is left and says what the account still does not have. */
  readonly settle: (
    userId: string,
  ) => Promise<"sent" | "refused" | KeysMissing>;
  /**
   * Takes the record out of this browser. False when the browser did not let us. With more missing than `shown`, the
   * number the person was told, it erases nothing and says what is missing.
   */
  readonly erase: (
    userId: string,
    shown: number,
  ) => Promise<boolean | KeysMissing>;
  /** The account is deleted: whoever signs in next is asked again. */
  readonly forget: (userId: string) => void;
};

export const keysService: KeysService = {
  open: (account) => openKeys(account, keysStore),
  agreed: keysAgreement.has,
  agree: (userId) => agreeToKeys(userId, keysStore),
  missing: (userId) => keysStore.missing(userId),
  settle: (userId) => settleKeys(userId, keysStore),
  erase: (userId, shown) => eraseKeys(userId, keysStore, shown),
  forget: keysAgreement.forget,
};

export const keysAccount = (user: UserDetails): KeysAccount => ({
  id: user.id,
  email: user.email ?? undefined,
  google: user.externalId.some(({ provider }) => provider === "google"),
});

const verses = (n: number) =>
  n === 1 ? "1 verse" : `${n.toLocaleString("en-US")} verses`;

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
  /** How many verses a sign-out would lose. */
  unsent: (missing: KeysMissing) =>
    `Your account does not have the keystrokes of ${verses(missingTotal(missing))} you typed in Read in this browser.`,
  /** `agreed`: the person agreed to send keystrokes, so staying signed in is enough. */
  ifYouSignOut: (missing: KeysMissing, agreed: boolean) => {
    const waits = missing.unsent > 0;
    const refused = missingTotal(missing) > missing.unsent;
    const stay = !waits
      ? "keeps them"
      : `keeps them, and sends ${refused ? "the ones your account can take" : "them"} ${agreed ? "when it can" : "once you agree below"}`;
    return `If you sign out now, they are removed from this browser and cannot be brought back. If you stay signed in, this browser ${stay}.`;
  },
  clock: ({ clock }: KeysMissing) =>
    `This device's clock is ahead of the right time. Because of it, ${verses(clock)} you typed in Read ${clock === 1 ? "is" : "are"} waiting in this browser to reach your account. Setting the clock right keeps it from happening to the next ones.`,
  notKept: ({ overlap, text, full }: KeysMissing) =>
    [
      `Your account did not keep ${verses(overlap + text + full)} you typed in Read in this browser. They do not count toward your score.`,
      overlap > 0 &&
        `${verses(overlap)}: typed at the same time as another verse your account has.`,
      text > 0 &&
        `${verses(text)}: the wording is not the one we have for that verse now.`,
      full > 0 &&
        `${verses(full)}: an account keeps at most ${verses(keysMaximum)}, and yours has that many.`,
    ].filter((line) => line !== false),
  /** Asked before an account is deleted. */
  deleted: (missing: KeysMissing) =>
    `${keysCopy.unsent(missing)} They are removed from this browser too.`,
  /** More was typed in another tab between the question and the erase. */
  leftBehind:
    "More verses were typed in this browser while your account was being deleted, so this browser still holds its copy of your keystrokes. To remove it, clear this site's data in your browser's settings.",
  eraseAgain:
    "This browser did not let us remove its copy of your keystrokes. We try again the next time you open this site here. To remove it now, clear this site's data in your browser's settings.",
};
