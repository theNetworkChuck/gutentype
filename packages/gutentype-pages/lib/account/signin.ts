import { type DaysStore, eraseSignedOut } from "@gutentype/challenge";
import {
  accountHeader,
  mailLimits,
  mailLimitText,
  type SignInDoors,
  signInDoorsPath,
} from "@gutentype/content";
import { request } from "@keybr/request";

/** CONTRACTS § 5: shown before anything is sent (ISC-56); the doors stay shut until it is accepted (ISC-63). */
export const consentSentence =
  "Signing in stores your email, which books and chapters you typed, and on which days and for how many minutes you typed, so they follow you to other devices.";

export type AgeGate = "invalid" | "under13" | "ok";

/**
 * ISC-57: the birth year decides before any door opens. A year alone cannot tell a 12-year-old from a 13-year-old
 * born the same year, so anyone who could still be 12 this year continues without an account.
 */
export function ageGate(value: string, thisYear: number): AgeGate {
  const text = value.trim();
  if (!/^\d{4}$/.test(text)) return "invalid";
  const year = Number(text);
  if (year > thisYear || year < thisYear - 120) return "invalid";
  return thisYear - year < 14 ? "under13" : "ok";
}

export type SignInBody = {
  readonly email: string;
  readonly birthYear: number;
  readonly consent: true;
};

/** The body of `POST /auth/login/register-email` (CONTRACTS § 5); never built for someone who may be under 13. */
export function signInBody(
  email: string,
  birthYear: number,
  thisYear: number,
): SignInBody {
  checkAge(birthYear, thisYear);
  const address = email.trim();
  if (address === "") throw new Error("An email address is required.");
  return { email: address, birthYear, consent: true };
}

/** The Google door (CONTRACTS § 5): the birth year and the consent travel with it into the session. */
export function googleSignInUrl(birthYear: number, thisYear: number): string {
  checkAge(birthYear, thisYear);
  return `/auth/oauth-init/google?birthYear=${birthYear}&consent=true`;
}

function checkAge(birthYear: number, thisYear: number): void {
  if (ageGate(String(birthYear), thisYear) !== "ok") {
    throw new Error("No account for anyone who may be under 13.");
  }
}

/** Everything the account page does that leaves the page, so tests can watch it. */
export type AccountService = {
  /** Whether the server can send a sign-in email (ISC-124). */
  readonly emailDoor: () => Promise<boolean>;
  readonly registerEmail: (body: SignInBody) => Promise<void>;
  readonly goTo: (url: string) => void;
  /** Deletes this person's account, and nothing when someone else is signed in by now. */
  readonly deleteAccount: (userId: string) => Promise<void>;
  readonly confirm: (message: string) => boolean;
  readonly syncReadProgress: () => Promise<void>;
  readonly days: DaysStore;
  /** After the account is deleted: whoever signs in next is asked about their days again. */
  readonly forgetDays: (userId: string) => void;
  /** The page is open with nobody signed in. */
  readonly signedOut: () => Promise<void>;
};

/** Before the words that say the page is out of date, when that is why the server did not delete the account. */
export const notDeleted = "Your account was not deleted.";

/**
 * A sign-in request error, worded for the person (ISC-125). The status is read: 429 past the hourly limits (ISC-58),
 * 400 for an address the server does not take. The server's words are only compared with the ones for a day's limit
 * (ISC-132), and never shown when they are any others. Everything else is an email that did not go out, whatever the
 * reason, no answer included.
 */
export function signInErrorText(error: unknown, now = Date.now()): string {
  const { status, message } = (error ?? {}) as {
    status?: number;
    message?: string;
  };
  for (const limit of mailLimits) {
    for (const google of [true, false]) {
      if (message === mailLimitText(limit, google)) {
        return mailLimitText(limit, google, nextMidnightUtc(now));
      }
    }
  }
  switch (status) {
    case 429:
      return "Too many sign-in links were asked for. Try again in an hour, or continue with Google.";
    case 400:
      return "The email could not be sent. Check the address and try again, or continue with Google.";
    default:
      return "The email could not be sent. Continue with Google, or try again later.";
  }
}

/** The next midnight UTC, when a new day's emails begin, on this person's clock. */
function nextMidnightUtc(now: number): string {
  const day = 24 * 60 * 60 * 1000;
  return new Date((Math.floor(now / day) + 1) * day).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
}

export async function getEmailDoor(): Promise<boolean> {
  const response = await request.GET(signInDoorsPath).send();
  const doors = await response.json<Partial<SignInDoors> | null>();
  return doors?.email === true;
}

export async function postSignInBody(body: SignInBody): Promise<void> {
  const response = await request.POST("/auth/login/register-email").send(body);
  await response.blob(); // Ignore.
}

export async function deleteAccountRequest(userId: string): Promise<void> {
  const response = await request
    .DELETE("/_/account")
    .header(accountHeader, userId)
    .send();
  await response.blob(); // Ignore.
}

let cleared = false;

/**
 * Sign out on the page takes the person's days out of this browser before it goes to the sign-out address. Someone who
 * opens that address by hand is sent straight here by it, and nothing else sends anyone here with nobody signed in:
 * their days go now. After a session that only ran out nobody is sent here, and the days wait for their person.
 */
export async function clearAfterSignOut(
  opened: PageOpened | null = howOpened(),
  erase: () => Promise<readonly string[]> = eraseSignedOut,
): Promise<void> {
  if (
    cleared || // Once a page: another tab may have signed in since.
    opened == null ||
    opened.redirectCount === 0 ||
    new URL(opened.name).pathname !== "/account"
  ) {
    return;
  }
  cleared = true;
  for (const id of await erase()) forget(syncMarkKey(id));
}

type PageOpened = Pick<PerformanceNavigationTiming, "name" | "redirectCount">;

function howOpened(): PageOpened | null {
  const [entry] = globalThis.performance?.getEntriesByType("navigation") ?? [];
  return (entry as PerformanceNavigationTiming | undefined) ?? null;
}

/** Takes a mark out of this browser. */
export function forget(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Nothing to forget.
  }
}

/** The once-per-sign-in mark for the first Read merge; cleared on sign-out so the next sign-in merges again. */
export const syncMarkKey = (userId: string) =>
  `gutentype.read-synced.${userId}`;
