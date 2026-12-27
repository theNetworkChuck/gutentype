import { createHmac } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { type Context } from "@fastr/core";
import {
  type Session,
  type SessionOptions,
  type SessionState,
} from "@fastr/middleware-session";
import { DataDir } from "@keybr/config";
import { dayOf, hashedCountName, takeOne } from "./counter.ts";
import {
  consumeLoginToken,
  hashSalt,
  liveLinkMadeAt,
  saltedHash,
} from "./signin.ts";

/*
 * A double press on the sign-in link's button (ISC-126). The page runs no script (gate.ts), so both presses reach the
 * server. The browser drops the first answer, its new session cookie included, and shows the second, which finds the
 * link already used. So the two must share a session from before the first press:
 *
 *   - Opening the page gives the browser a session id made then and there, with nothing new in it, and the button's
 *     address carries a proof that ties that id to this link.
 *   - The first press uses the link up and signs that same session in.
 *   - A later press with the proof, whose link is gone, waits for its own session to be signed in and goes on to the
 *     account. It gives the browser nothing the browser's session does not already hold.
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

/**
 * How many sessions one link may start: a mail scanner, a previewer and the person's own two browsers fit. Each leaves
 * a session file for 14 days, and nothing else would stop someone opening their own link a million times.
 */
export const sessionsPerLink = 5;

/**
 * Gives the browser that opens the link a session id of its own; answers the proof for the page's button. Without one
 * (a link that is no good, or one past its sessions) the browser's session is not touched, and a press on a good link
 * still signs in, under a new id; only a double press is not covered then.
 */
export async function openSignInPage(
  ctx: Context<SessionState>,
  token: string,
): Promise<string | null> {
  const madeAt = await liveLinkMadeAt(token);
  if (madeAt == null) {
    return null; // Nothing to sign in to. Otherwise any made-up address would leave a session file on the server.
  }
  const dataDir = ctx.container.get(DataDir);
  const link = saltedHash(await hashSalt(dataDir), `link:${token}`);
  // Under the day the link was made, so that midnight does not start a new count.
  if (!(await takeOne(hashedCountName(link), dayOf(madeAt), sessionsPerLink))) {
    return null;
  }
  const { session } = ctx.state;
  session.start();
  session.regenerate(); // Someone already signed in stays so, under a new id.
  return await pageProof(dataDir, session.id!, token);
}

/** The press: signs the browser in and answers true, or answers false when the link is no good. */
export async function pressSignIn(
  ctx: Context<SessionState>,
  token: string,
  proof: string | null,
): Promise<boolean> {
  const { session } = ctx.state;
  const ownPage =
    session.id != null &&
    proof != null &&
    proof === (await pageProof(ctx.container.get(DataDir), session.id, token));
  const user = await consumeLoginToken(token);
  if (user != null) {
    if (!ownPage) {
      session.destroy();
      session.start();
    }
    signIn(session, user.id!);
    return true;
  }
  if (ownPage) {
    const userId = await signedInByOtherPress(ctx);
    if (userId != null) {
      signIn(session, userId);
      return true;
    }
  }
  return false;
}

function signIn(session: Session, userId: number): void {
  session.clear();
  session.set("userId", userId);
}

const waitMs = 1500;
const stepMs = 100;

/**
 * Who this session is signed in as once the press that used the link has saved it, read from the store because this
 * request's own copy may be older. When nothing changes in time the answer is whoever was signed in all along, or
 * nobody. A session that is gone (signed out, account deleted) stays gone.
 */
async function signedInByOtherPress({
  state: { session },
  container,
}: Context<SessionState>): Promise<number | null> {
  const { store } = container.get<SessionOptions>("sessionOptions");
  if (store == null || store === "cookie") {
    return null;
  }
  const before = session.get("userId") as number | null;
  const giveUpAt = Date.now() + waitMs;
  for (;;) {
    const stored = await store.load(session.id!);
    if (stored == null) {
      return null;
    }
    const userId = (stored.data.userId as number | undefined) ?? null;
    if ((userId != null && userId !== before) || Date.now() >= giveUpAt) {
      return userId;
    }
    // Uneven steps: a third press waits too, and two that save the one session file at the same moment can fail.
    await delay(Math.random() * stepMs);
  }
}
