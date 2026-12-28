import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { type Context } from "@fastr/core";
import { HttpError } from "@fastr/errors";
import {
  type Session,
  type SessionOptions,
  type SessionState,
} from "@fastr/middleware-session";
import { DataDir } from "@keybr/config";
import { User } from "@keybr/database";
import { Logger } from "@keybr/logger";
import { dayOf, hashedCountName, takeOne } from "./counter.ts";
import {
  consumeLoginToken,
  hashSalt,
  liveLink,
  normalizeEmail,
  putLoginTokenBack,
  saltedHash,
} from "./signin.ts";

/*
 * A double press on the sign-in link's button (ISC-126). The page runs no script (gate.ts), so both presses reach the
 * server. The browser drops the first answer, its new session cookie included, and shows the second, which finds the
 * link already used. So the two must share a session from before the first press:
 *
 *   - Opening the page gives the browser a session id made then and there, with nothing new in it, and the button's
 *     address carries a proof that ties that id to this link, and one that ties it to the link's email address.
 *   - The first press uses the link up and signs that same session in. The link is used up only if that is saved.
 *   - A later press with the proof, whose link is gone, waits for its own session to be signed in as the link's owner
 *     and goes on to the account. It gives the browser nothing the browser's session does not already hold. Someone
 *     signed in as anyone else is told that the link no longer works.
 *
 * Without the proof nothing changes: a used link is refused, and a good one signs in under a new session id. That is
 * also what keeps out session fixation: an id planted in someone's browser has no proof for their link, so it is
 * replaced, never signed in. All of it runs after `assertSameOrigin`, which it does not touch (ISC-78).
 */

async function pageProof(
  dataDir: DataDir,
  sessionId: string,
  token: string,
): Promise<string> {
  return createHmac("sha256", await hashSalt(dataDir))
    .update(`sign-in-page:${sessionId}:${token}`)
    .digest("hex");
}

/** Compares a proof from a request with ours in a time that does not tell how much of it was right. */
function same(given: string, ours: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(ours);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Says whose link the page was opened for. Once the link is used, nothing on the server does. */
async function ownerProof(
  dataDir: DataDir,
  sessionId: string,
  token: string,
  email: string,
): Promise<string> {
  return createHmac("sha256", await hashSalt(dataDir))
    .update(`sign-in-owner:${sessionId}:${token}:${normalizeEmail(email)}`)
    .digest("hex");
}

/**
 * Cap the empty files left by scanners. After this, the fresh id lives only in the browser until a press succeeds.
 */
export const sessionsPerLink = 5;

/**
 * Gives every live page a fresh id and the same proof, regardless of how many times the link was opened.
 */
export async function openSignInPage(
  ctx: Context<SessionState>,
  token: string,
): Promise<string | null> {
  const live = await liveLink(token);
  if (live == null) {
    return null; // Nothing to sign in to. Otherwise any made-up address would leave a session file on the server.
  }
  const dataDir = ctx.container.get(DataDir);
  const link = saltedHash(await hashSalt(dataDir), `link:${token}`);
  // Under the day the link was made, so that midnight does not start a new count.
  const day = dayOf(live.madeAt);
  const { session } = ctx.state;
  let id: string;
  if (
    (await takeOne(hashedCountName(link), day, sessionsPerLink)) ||
    session.has("userId")
  ) {
    session.start();
    session.regenerate();
    id = session.id!;
  } else {
    id = randomBytes(20).toString("hex");
    setSessionCookie(ctx, id, null);
  }
  return [
    await pageProof(dataDir, id, token),
    await ownerProof(dataDir, id, token, live.email),
  ].join(".");
}

/** Replace a previously loaded session through Fastr, with the same cookie settings as a regular sign-in. */
function setSessionCookie(
  ctx: Context<SessionState>,
  id: string,
  expires: Date | null,
): void {
  const {
    key = "session",
    domain,
    path,
    httpOnly,
    secure,
    sameSite,
  } = ctx.container.get<SessionOptions>("sessionOptions");
  const { cookies } = ctx;
  const send = () =>
    cookies.set(key, id, { domain, path, httpOnly, secure, sameSite, expires });
  if (!ctx.state.session.started) {
    send();
    return;
  }
  // Fastr retires the old file and expires its cookie at commit. Replace that cookie on this response only.
  ctx.state.session.destroy();
  const remove = cookies.delete.bind(cookies);
  cookies.delete = (name, options) =>
    name === key ? send() : remove(name, options);
}

/** The press: signs the browser in and answers true, or answers false when the link is no good. */
export async function pressSignIn(
  ctx: Context<SessionState>,
  token: string,
  proof: string | null,
): Promise<boolean> {
  const { session } = ctx.state;
  const {
    store,
    key = "session",
    maxAge = 86400,
  } = ctx.container.get<SessionOptions>("sessionOptions");
  // Fastr loads only ids with a file. Never adopt a bare cookie without the page's proof for this exact link.
  const cookie = ctx.cookies.get(key);
  const id =
    session.id ?? (cookie && /^[a-f0-9]{40}$/.test(cookie) ? cookie : null);
  const dataDir = ctx.container.get(DataDir);
  const [page = "", owner = ""] = proof?.split(".") ?? [];
  const ownPage = id != null && same(page, await pageProof(dataDir, id, token));
  const pending =
    ownPage && !session.started && store != null && store !== "cookie";
  const live = await liveLink(token);
  const user = await consumeLoginToken(token);
  if (user != null) {
    try {
      if (pending) {
        const expires =
          maxAge === "session" ? null : Math.floor(Date.now() / 1000) + maxAge;
        await store.store(id, { expires, data: { userId: user.id! } });
        setSessionCookie(
          ctx,
          id,
          expires == null ? null : new Date(expires * 1000),
        );
      } else {
        if (!ownPage) {
          session.destroy();
          session.start();
        }
        signIn(session, user.id!);
        await saveNow(ctx);
      }
    } catch (err: any) {
      const back =
        live != null && (await putLoginTokenBack({ ...live, token }));
      throw notFinished(err, back);
    }
    return true;
  }
  if (ownPage) {
    const saved = await signedInByOtherPress(
      ctx,
      id,
      pending,
      async (email) => {
        return same(owner, await ownerProof(dataDir, id, token, email));
      },
    );
    if (saved != null) {
      if (pending) {
        setSessionCookie(ctx, id, saved.expires);
      } else {
        signIn(session, saved.userId);
      }
      return true;
    }
    if ((await liveLink(token)) != null) {
      throw notFinished(new Error("The other press could not save"), true);
    }
  }
  return false;
}

function signIn(session: Session, userId: number): void {
  session.clear();
  session.set("userId", userId);
}

/**
 * Saves the session before the press is answered, while the link can still be put back. The page's own session may be
 * locked by another request; a new id has a file that nobody else holds.
 */
async function saveNow({
  state: { session },
  container,
}: Context<SessionState>): Promise<void> {
  const { store } = container.get<SessionOptions>("sessionOptions");
  if (store == null || store === "cookie") {
    return;
  }
  const save = async () => {
    const expires = session.expires;
    await store.store(session.id!, {
      expires: expires != null ? Math.floor(expires.getTime() / 1000) : null,
      data: Object.fromEntries(session.entries()),
    });
  };
  try {
    await save();
  } catch (err: any) {
    Logger.warn("Session not saved, trying a new one: %s", String(err?.name));
    session.regenerate();
    await save();
  }
}

/** The page after a press that could not be finished; what it says of the link is true. */
function notFinished(cause: Error, linkIsBack: boolean): HttpError {
  return new HttpError(503, "Sign-in not finished", {
    cause,
    expose: true,
    description:
      "The server could not finish signing you in. " +
      (linkIsBack
        ? "Your link still works until it is 15 minutes old: wait a minute, then open it again."
        : "This link no longer works. Wait a minute, then ask for a new one on the account page."),
  });
}

const waitMs = 1500;
const stepMs = 100;

/**
 * The link's owner, once the press that used the link has signed this session in, read from the store because this
 * request's own copy may be older. Nobody when that does not happen in time: another browser used the link, or it was
 * too old. A session that is gone (signed out, account deleted) stays gone.
 */
async function signedInByOtherPress(
  { container }: Context<SessionState>,
  id: string,
  pending: boolean,
  isOwner: (email: string) => Promise<boolean>,
): Promise<{ userId: number; expires: Date | null } | null> {
  const { store } = container.get<SessionOptions>("sessionOptions");
  if (store == null || store === "cookie") {
    return null;
  }
  let seen: number | null = null;
  const giveUpAt = Date.now() + waitMs;
  for (;;) {
    const stored = await store.load(id);
    const expires =
      stored?.expires == null ? null : new Date(stored.expires * 1000);
    if (
      (stored == null && !pending) ||
      (expires != null && expires.getTime() <= Date.now())
    ) {
      return null;
    }
    const userId = (stored?.data.userId as number | undefined) ?? null;
    if (userId != null && userId !== seen) {
      seen = userId;
      const email = (await User.findById(userId))?.email;
      if (email != null && (await isOwner(email))) {
        return { userId, expires };
      }
    }
    if (Date.now() >= giveUpAt) {
      return null;
    }
    // Uneven steps: a third press waits too, and two that save the one session file at the same moment can fail.
    await delay(Math.random() * stepMs);
  }
}
