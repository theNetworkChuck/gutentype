import { ApplicationError } from "@fastr/errors";
import { Env } from "@keybr/config";
import { type Knex } from "knex";
import { Model } from "objection";
import { dayOf } from "./counter.ts";
import { counterTable, ensureDatabase } from "./schema.ts";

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
 * Takes one of today's sends, or answers false when none is left. One UPDATE both checks and adds, so four workers
 * racing can never take more than the cap. A send that then fails stays counted: the mail service may have counted it.
 */
export async function takeDailyMail({
  now = Date.now(),
  knex = Model.knex(),
}: { now?: number; knex?: Knex } = {}): Promise<boolean> {
  await ensureDatabase(knex);
  const today = { name: mailCounter, day: dayOf(now) };
  await knex(counterTable)
    .insert({ ...today, count: 0 })
    .onConflict(["name", "day"])
    .ignore();
  const updated = await knex(counterTable)
    .where(today)
    .where("count", "<", mailPerDay)
    .increment("count", 1);
  return updated === 1;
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
