import { ApplicationError } from "@fastr/errors";
import { type MailLimit, mailLimitText } from "@gutentype/content";
import { type DataDir, Env } from "@keybr/config";
import { User } from "@keybr/database";
import { type Knex } from "knex";
import { Model } from "objection";
import { dayOf, hashedCount, hashedCountName, takeOne } from "./counter.ts";
import { counterTable } from "./schema.ts";
import { hashSalt, networkOf, normalizeEmail, saltedHash } from "./signin.ts";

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

/** Whether this server is set up to sign people in with Google. */
function canUseGoogle(): boolean {
  return ["AUTH_GOOGLE_CLIENT_ID", "AUTH_GOOGLE_CLIENT_SECRET"].every(
    (name) => Env.getString(name, "").trim() !== "",
  );
}

/**
 * What a link that no longer works says. The way on is a door this server has right now, if any (ISC-124). Without the
 * page's proof a double press cannot be told from an old link (double-press.ts), so the words then cover both.
 */
export function deadLinkText(proof: string | null): string {
  const twice =
    proof == null
      ? "If you pressed the button twice just now, you may already be signed in: look at the account page. If not, enter"
      : "Enter";
  return (
    "This sign-in link was already used or is more than 15 minutes old. " +
    (canSendMail()
      ? `${twice} your email again to get a new link.`
      : canUseGoogle()
        ? "Signing in by email is off right now. Open the account page and press Continue with Google."
        : "Signing in is off right now. You can keep typing without an account.")
  );
}

/**
 * The one answer for a sign-in email that does not go out because no mail is set up or because the send failed
 * (ISC-125). An `ApplicationError`, because Keybr's error handler logs a request's headers for other server errors.
 */
export function mailNotSent(): ApplicationError {
  return new ApplicationError("The email could not be sent.", { status: 503 });
}

/** The answer past one of the day's limits: why, and when it opens again. */
export function mailLimitReached(limit: MailLimit): ApplicationError {
  return new ApplicationError(mailLimitText(limit, canUseGoogle()), {
    status: 503,
  });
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
 * How many of the day's emails may go to addresses with no account. Anyone can make those up, from as many networks as
 * they like, so the other 30 are out of their reach: people who already have an account keep their door.
 */
export const newAddressMailPerDay = 60;

/** Its row in the counter table, a number and nothing else, like `mailCounter`. */
export const newAddressMailCounter = "sign-in-email-new";

/** One network's share of those: a big family can sign up on one evening, one stranger alone cannot use the 60 up. */
export const networkMailPerDay = 10;

/** What an address with an account gets a day, beside its 3 an hour. It draws on no network's share. */
export const memberMailPerDay = 5;

/** Takes one of a day's emails counted under this, which is kept only as a hash that is different every day. */
async function takeHashed(
  dataDir: DataDir,
  what: string,
  max: number,
  now: number,
  knex: Knex,
): Promise<boolean> {
  const day = dayOf(now);
  return await takeOne(await countName(dataDir, day, what), day, max, knex);
}

const countName = async (dataDir: DataDir, day: string, what: string) =>
  hashedCountName(saltedHash(await hashSalt(dataDir), `mail:${day}:${what}`));

const toMember = (email: string) => `to:${normalizeEmail(email)}`;

/** Deletes the counts of the emails sent to this address, when its account is deleted. */
export async function forgetMemberMail(
  dataDir: DataDir,
  email: string,
  knex: Knex,
): Promise<void> {
  const rows: { day: string }[] = await knex(counterTable)
    .where("name", "like", `${hashedCount}%`)
    .distinct("day");
  for (const { day } of rows) {
    const name = await countName(dataDir, day, toMember(email));
    await knex(counterTable).where({ name, day }).delete();
  }
}

export async function takeNetworkMail(
  dataDir: DataDir,
  ip: string,
  { now = Date.now(), knex = Model.knex() }: { now?: number; knex?: Knex } = {},
): Promise<boolean> {
  return await takeHashed(dataDir, networkOf(ip), networkMailPerDay, now, knex);
}

/**
 * Takes one of today's emails for this address, or answers whose are used up. The smallest limit is asked first, so
 * someone past their own takes nothing from anyone else.
 */
export async function takeMail(
  dataDir: DataDir,
  email: string,
  ip: string,
  { now = Date.now(), knex = Model.knex() }: { now?: number; knex?: Knex } = {},
): Promise<MailLimit | null> {
  const address = normalizeEmail(email);
  if ((await User.findByEmail(address)) != null) {
    const own = toMember(address);
    if (!(await takeHashed(dataDir, own, memberMailPerDay, now, knex))) {
      return "address";
    }
  } else {
    if (!(await takeNetworkMail(dataDir, ip, { now, knex }))) {
      return "network";
    }
    const day = dayOf(now);
    if (
      !(await takeOne(newAddressMailCounter, day, newAddressMailPerDay, knex))
    ) {
      return "site";
    }
  }
  return (await takeDailyMail({ now, knex })) ? null : "site";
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
