import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { isIPv6 } from "node:net";
import { dirname } from "node:path";
import { type Context } from "@fastr/core";
import { BadRequestError, createError, ForbiddenError } from "@fastr/errors";
import { signedOutCookie, siteName } from "@gutentype/content";
import { type DataDir, Env } from "@keybr/config";
import { User, UserLoginRequest } from "@keybr/database";
import { type Knex } from "knex";
import { Model } from "objection";
import { z } from "zod";
import { dayOf, hashedCount } from "./counter.ts";
import { counterTable, ensureDatabase, signInAttemptTable } from "./schema.ts";

/*
 * Sign-in rules (CONTRACTS § 5): a birth year and the consent flag before any link is sent, single-use links that
 * live 15 minutes, made with crypto.randomBytes, and rate limits kept as salted hashes for one hour.
 */

export const TooManyRequestsError = createError(429);

/** Accounts are for people 13 and older (ISC-57). */
export const minimumAge = 13;

/**
 * A birth year alone cannot tell a 12-year-old from a 13-year-old, so the year a person turns 13 is still refused:
 * only someone who turns 14 or more this calendar year has certainly had their 13th birthday.
 */
export function isOldEnough(
  birthYear: unknown,
  now: Date = new Date(),
): boolean {
  const year = now.getUTCFullYear();
  return (
    typeof birthYear === "number" &&
    Number.isInteger(birthYear) &&
    birthYear >= 1900 &&
    birthYear <= year &&
    year - birthYear > minimumAge
  );
}

const TSignIn = z.object({
  email: z.string().trim().min(1).max(64).email(),
  birthYear: z.number().int(),
  consent: z.literal(true),
});

export type SignIn = { readonly email: string; readonly birthYear: number };

/** The register-email body, or 400 (nothing written) when the birth year says under 13 or consent is missing. */
export function parseSignIn(body: unknown): SignIn {
  const result = TSignIn.safeParse(body);
  if (!result.success || !isOldEnough(result.data.birthYear)) {
    throw new BadRequestError(
      "Sign-in needs a birth year of someone 13 or older and your consent",
    );
  }
  return {
    email: normalizeEmail(result.data.email),
    birthYear: result.data.birthYear,
  };
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** The two answers Google sign-in carries through the session (`?birthYear=&consent=true` on oauth-init). */
export function parseOAuthAnswers(
  birthYear: string | null,
  consent: string | null,
): { birthYear: number } | null {
  if (birthYear == null && consent == null) {
    return null; // An existing account may sign in without answering again; the callback decides.
  }
  const year = Number(birthYear);
  if (
    consent !== "true" ||
    birthYear == null ||
    !/^\d{4}$/.test(birthYear) ||
    !isOldEnough(year)
  ) {
    throw new BadRequestError(
      "Sign-in needs a birth year of someone 13 or older and your consent",
    );
  }
  return { birthYear: year };
}

// Rate limits (ISC-58).

export const linksPerAddressPerHour = 3;
export const linksPerNetworkPerHour = 20;
const hour = 60 * 60 * 1000;

const salts = new Map<string, Promise<string>>();

/**
 * The salt for the rate-limit hashes: `GUTENTYPE_HASH_SALT`, or a random one kept in the data directory so every
 * worker process uses the same one.
 */
export function hashSalt(dataDir: DataDir): Promise<string> {
  const fromEnv = Env.getString("GUTENTYPE_HASH_SALT", "");
  if (fromEnv) {
    return Promise.resolve(fromEnv);
  }
  const path = dataDir.dataPath("gutentype", "hash-salt");
  let p = salts.get(path);
  if (p == null) {
    p = (async () => {
      try {
        return (await readFile(path, "utf8")).trim();
      } catch (err: any) {
        if (err.code !== "ENOENT") throw err;
      }
      await mkdir(dirname(path), { recursive: true });
      const salt = randomBytes(32).toString("hex");
      try {
        await writeFile(path, salt, { flag: "wx", mode: 0o600 });
        return salt;
      } catch (err: any) {
        if (err.code !== "EEXIST") throw err;
        return (await readFile(path, "utf8")).trim();
      }
    })();
    salts.set(path, p);
    p.catch(() => salts.delete(path));
  }
  return p;
}

export function saltedHash(salt: string, value: string): string {
  return createHash("sha256")
    .update(salt)
    .update("\0")
    .update(value)
    .digest("hex");
}

/**
 * The client's address, used only to rate-limit sign-in links (and stored only as a salted hash): Cloudflare's
 * `CF-Connecting-IP`, else the first `X-Forwarded-For` hop, else the socket. Both headers can be forged by anyone
 * who reaches the origin directly, so the deploy lets only Cloudflare reach it.
 */
export function clientAddress(ctx: Context): string {
  const cf = ctx.request.headers.get("CF-Connecting-IP");
  if (cf) return cf.trim();
  const xff = ctx.request.headers.get("X-Forwarded-For");
  if (xff) return xff.split(",")[0].trim();
  return ctx.request.req.socket.remoteAddress ?? "";
}

/**
 * The network an address belongs to, for the limits: an IPv4 address itself, or an IPv6 address's /56. One home is
 * usually given a whole /56 and can use any address in it, so an IPv6 address alone says nothing about who is asking.
 */
export function networkOf(address: string): string {
  const [ip] = address.split("%"); // A zone (`fe80::1%en0`) is not part of the address.
  if (!isIPv6(ip)) {
    return address;
  }
  const parse = (part: string) =>
    part === ""
      ? []
      : part.split(":").flatMap((group) => {
          if (!group.includes(".")) return [parseInt(group, 16)];
          const [a, b, c, d] = group.split(".").map(Number);
          return [a * 256 + b, c * 256 + d];
        });
  const [head, tail] = ip.split("::");
  const start = parse(head);
  const end = parse(tail ?? "");
  const groups = [
    ...start,
    ...Array<number>(8 - start.length - end.length).fill(0),
    ...end,
  ];
  if (groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff) {
    return groups
      .slice(6)
      .flatMap((g) => [g >> 8, g & 255])
      .join("."); // An IPv4 address written as IPv6.
  }
  const [a, b, c, d] = groups;
  return `${[a, b, c, d & 0xff00].map((g) => g.toString(16)).join(":")}::/56`;
}

/**
 * Deletes what is past its time: links older than 15 minutes, rate-limit hashes older than an hour, and the hashed
 * counts of a day that has been over for an hour (a link made just before midnight is still counted after it). It runs first on
 * every sign-in request, before anything can refuse it, because `/privacy` says the next request deletes them (ISC-130).
 */
export async function deleteOldSignIns({
  now = Date.now(),
  knex = Model.knex(),
}: { now?: number; knex?: Knex } = {}): Promise<void> {
  await ensureDatabase(knex);
  await UserLoginRequest.query(knex)
    .where("createdAt", "<", new Date(now - linkLifetimeMs))
    .delete();
  await knex(signInAttemptTable)
    .where("created_at", "<", now - hour)
    .delete();
  await knex(counterTable)
    .where("name", "like", `${hashedCount}%`)
    .where("day", "<", dayOf(now - hour))
    .delete();
}

/**
 * Refuses (429) past 3 links per address or 20 per network (`networkOf`) in an hour. The attempt is recorded first and
 * counted after, so four workers racing on one address can never all pass a count taken before any of them wrote:
 * a race can only refuse one too many, never let one too many through. Refused attempts stay counted for the hour.
 */
export async function checkSignInRate(
  dataDir: DataDir,
  email: string,
  ip: string,
  { now = Date.now(), knex = Model.knex() }: { now?: number; knex?: Knex } = {},
): Promise<void> {
  await ensureDatabase(knex);
  const salt = await hashSalt(dataDir);
  const emailHash = saltedHash(salt, `email:${normalizeEmail(email)}`);
  const ipHash = saltedHash(salt, `ip:${networkOf(ip)}`);
  const count = async (column: string, value: string) => {
    const [{ n }] = await knex(signInAttemptTable)
      .where(column, value)
      .where("created_at", ">=", now - hour)
      .count({ n: "*" });
    return Number(n);
  };
  await knex(signInAttemptTable).insert({
    email_hash: emailHash,
    ip_hash: ipHash,
    created_at: now,
  });
  if (
    (await count("email_hash", emailHash)) > linksPerAddressPerHour ||
    (await count("ip_hash", ipHash)) > linksPerNetworkPerHour
  ) {
    throw new TooManyRequestsError(
      "Too many sign-in links were asked for. Try again in an hour.",
    );
  }
}

/** The email hash a person's sign-in attempts are stored under, so deleting the account deletes them. */
export async function signInEmailHash(
  dataDir: DataDir,
  email: string,
): Promise<string> {
  return saltedHash(await hashSalt(dataDir), `email:${normalizeEmail(email)}`);
}

// Login links (ISC-67).

export const linkLifetimeMs = 15 * 60 * 1000;

/** A new single-use token for this address; any earlier link for it stops working. */
export async function createLoginToken(
  email: string,
  now = Date.now(),
): Promise<string> {
  await UserLoginRequest.query().where({ email }).delete();
  const accessToken = randomBytes(32).toString("base64url");
  await UserLoginRequest.query().insert({
    email,
    accessToken,
    createdAt: new Date(now),
  });
  return accessToken;
}

/** Whether this has the shape of a token at all; most addresses under `/login/` that nobody was sent do not. */
export const isLoginToken = (token: string): boolean =>
  /^[A-Za-z0-9_-]{32,64}$/.test(token);

/** When the link was made, if a press would sign someone in right now; else null. Reads only: the link stays. */
export async function liveLink(
  token: string,
  now = Date.now(),
): Promise<{ readonly email: string; readonly madeAt: number } | null> {
  const request = isLoginToken(token)
    ? await UserLoginRequest.findByAccessToken(token)
    : null;
  if (request == null) {
    return null;
  }
  const madeAt = new Date(request.createdAt!).getTime();
  return now - madeAt < linkLifetimeMs
    ? { email: request.email!, madeAt }
    : null;
}

/** Signs in with a token once: the row is deleted whatever happens next, and a link older than 15 minutes fails. */
export async function consumeLoginToken(
  token: string,
  now = Date.now(),
): Promise<User | null> {
  if (!isLoginToken(token)) {
    return null;
  }
  const request = await UserLoginRequest.findByAccessToken(token);
  if (request == null) {
    return null;
  }
  const deleted = await UserLoginRequest.query().deleteById(request.id!);
  if (deleted !== 1) {
    return null; // Someone else used it a moment ago.
  }
  const createdAt = new Date(request.createdAt!).getTime();
  if (!(now - createdAt < linkLifetimeMs)) {
    return null;
  }
  return await User.login(request.email!);
}

/**
 * Undoes `consumeLoginToken` for a press that then could not be finished: the same link, as old as it was. Answers
 * false, and leaves everything alone, when the address was sent a newer link in between.
 */
export async function putLoginTokenBack({
  email,
  token,
  madeAt,
}: {
  readonly email: string;
  readonly token: string;
  readonly madeAt: number;
}): Promise<boolean> {
  if ((await UserLoginRequest.query().where({ email })).length > 0) {
    return false;
  }
  await UserLoginRequest.query().insert({
    email,
    accessToken: token,
    createdAt: new Date(madeAt),
  });
  return true;
}

/** The sign-in email: it names Gutentype and says how long the link works. Plain product copy. */
export function signInMessage({
  email,
  link,
}: {
  readonly email: string;
  readonly link: string;
}) {
  return {
    to: email,
    subject: `Your ${siteName} sign-in link`,
    text: `Here is your link to sign in to ${siteName}:

${link}

It works once and expires in 15 minutes. If you did not ask for it, you can ignore this email.
`,
  };
}

/**
 * Who opened the sign-out address, which is a plain GET: the person ("own"), or a link or a picture on another site
 * ("other"). Typed by hand or from a bookmark it is `Sec-Fetch-Site: none`. A browser too old for that header names the
 * page the link was on; when it names none, that page may have forbidden it, and nobody can tell ("unknown").
 */
function whoAsked(
  ctx: Context,
  canonicalUrl: string,
): "own" | "other" | "unknown" {
  const site = ctx.request.headers.get("Sec-Fetch-Site");
  if (site != null) {
    return site === "same-origin" || site === "none" ? "own" : "other";
  }
  const page = ctx.request.headers.get("Referer");
  if (page == null) return "unknown";
  return URL.canParse(page) &&
    new URL(page).origin === new URL(canonicalUrl).origin
    ? "own"
    : "other";
}

/**
 * Whether the sign-out address ends the session: not for a link on another site. When it does, the person provably
 * asked and somebody was signed in, the account page is told whose days to take out of the browser, and only then:
 * days that were not sent yet go with them. In every other case they stay, as after a session that ran out.
 */
export function endsSession(
  ctx: Context,
  user: User | null,
  canonicalUrl: string,
): boolean {
  const asked = whoAsked(ctx, canonicalUrl);
  if (asked === "own" && user != null) {
    ctx.cookies.set(signedOutCookie, user.toDetails().id, {
      path: "/account",
      maxAge: 60,
      sameSite: "Strict",
      secure: Env.getBoolean("COOKIE_SECURE", true),
    });
  }
  return asked !== "other";
}

/**
 * Login CSRF guard for `POST /login/{token}` (Fable check, 2026-11-02). Another site auto-posting an attacker's
 * own link would sign a visitor into the attacker's account, and the visitor's reading progress would then sync
 * into it. The POST is accepted only when the browser says it came from this site: `Sec-Fetch-Site: same-origin`,
 * or an `Origin` equal to the site's own. A request with neither header is refused (every current browser sends
 * one on a form POST). Runs before the token is looked up, so a refused POST never uses a link up.
 */
export function assertSameOrigin(ctx: Context, canonicalUrl: string): void {
  const site = ctx.request.headers.get("Sec-Fetch-Site");
  const origin = ctx.request.headers.get("Origin");
  const own = new URL(canonicalUrl).origin;
  const ok =
    site != null
      ? site === "same-origin" && (origin == null || origin === own)
      : origin === own;
  if (!ok) {
    throw new ForbiddenError(
      "This sign-in must be confirmed on the Gutentype page itself.",
    );
  }
}
