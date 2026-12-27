import { ApplicationError } from "@fastr/errors";
import { type DataDir, Env } from "@keybr/config";
import { type Knex } from "knex";
import { Model } from "objection";
import { dayOf, hashedCountName, takeOne } from "./counter.ts";
import { hashSalt, networkOf, saltedHash } from "./signin.ts";

/*
 * When the sign-in email can be sent, and what is said when it cannot (GitHub #3). The email is the only mail this
 * server ever sends (ISC-114, one-mail-check.sh); its one call site is `createToken` in Keybr's auth/controller.ts.
 */

/** All four: without a from-address or a from-name, Keybr's mailer would send as keybr.com. */
const mailSettings = [
  "MAIL_DOMAIN",
  "MAIL_KEY",
  "MAIL_FROM_ADDRESS",
  "MAIL_FROM_NAME",
] as const;

/** Whether this server is set up to send mail (ISC-124). Without it the email door is not drawn. */
export function canSendMail(): boolean {
  return mailSettings.every((name) => Env.getString(name, "").trim() !== "");
}

/** What a link that no longer works says. The way on is the door the account page draws right now (ISC-124). */
export function deadLinkText(): string {
  return (
    "This sign-in link was already used or is more than 15 minutes old. " +
    (canSendMail()
      ? "Enter your email again to get a new link."
      : "Signing in by email is off right now. Open the account page and press Continue with Google.")
  );
}

/**
 * The one answer for every sign-in email that does not go out: no mail set up, the daily cap, or a send that failed
 * (ISC-125). An `ApplicationError`, because Keybr's error handler logs a request's headers for other server errors.
 */
export function mailNotSent(): ApplicationError {
  return new ApplicationError("The email could not be sent.", { status: 503 });
}

/**
 * Sign-in emails the whole site sends in one UTC day (ISC-132). Mailgun's free plan takes 100 a day; ten are left for
 * the operator's own tests.
 */
export const mailPerDay = 90;

/** The cap's row in the counter table. `isCountedName` does not know it, so no browser can add to it. */
export const mailCounter = "sign-in-email";

/**
 * Takes one of today's sends, or answers false when none is left. A send that then fails stays counted: the mail
 * service may have counted it.
 */
export async function takeDailyMail({
  now = Date.now(),
  knex = Model.knex(),
}: { now?: number; knex?: Knex } = {}): Promise<boolean> {
  return await takeOne(mailCounter, dayOf(now), mailPerDay, knex);
}

/**
 * One network's share of the day, so that no single stranger can use the day up and lock everyone else out. Five is
 * enough for a household (a sign-in lasts 14 days, and Google is always there), and it takes 18 networks to reach the cap.
 */
export const networkMailPerDay = 5;

/**
 * Takes one of this network's sends for the day. Asked before `takeDailyMail`, so a network past its share takes
 * nothing from anyone else. The network is kept only as a hash that is different every day.
 */
export async function takeNetworkMail(
  dataDir: DataDir,
  ip: string,
  { now = Date.now(), knex = Model.knex() }: { now?: number; knex?: Knex } = {},
): Promise<boolean> {
  const day = dayOf(now);
  const hash = saltedHash(
    await hashSalt(dataDir),
    `mail:${day}:${networkOf(ip)}`,
  );
  return await takeOne(hashedCountName(hash), day, networkMailPerDay, knex);
}

const sendTimeoutMs = 15_000;

/** Waits for a send, but not for ever: a mail service that never answers is a send that failed. */
export async function sendInTime(
  send: Promise<void>,
  timeoutMs = sendTimeoutMs,
): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`The mail service did not answer in ${timeoutMs} ms`));
    }, timeoutMs);
  });
  try {
    await Promise.race([send, late]);
  } finally {
    clearTimeout(timer);
  }
}
