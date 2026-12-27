/*
 * ISC-126: a double press on the sign-in link's button signs the person in once and shows no error. The browser drops
 * the first press's answer, its cookies included, and sends the second with the cookies the page was opened with; so
 * both presses here carry the page's own cookie. The link itself stays single-use (ISC-67): a press from any other
 * browser is refused, and so is one that did not come from the page (ISC-78, in signin-link.test.ts).
 */
import { deepEqual, equal, match, notEqual } from "node:assert/strict";
import { test } from "node:test";
import { type HttpResponse } from "@fastr/client";
import { Application } from "@fastr/core";
import { createLoginToken } from "@gutentype/server";
import { User, UserLoginRequest } from "@keybr/database";
import { Model } from "objection";
import { findUser, kMain, startApp, TestContext } from "./server-harness.ts";

const context = new TestContext();
const app = () => startApp(context.get(Application, kMain));

const sessionOf = (response: HttpResponse) =>
  /\bsession=([^;,]+)/.exec(String(response.headers.get("Set-Cookie")))?.[1] ??
  null;

/** Opens the link in a browser with this session cookie, or none: the page's cookie and where its button posts. */
async function open(token: string, session: string | null = null) {
  let call = app().GET(`/login/${token}`);
  if (session != null) call = call.header("Cookie", `session=${session}`);
  const response = await call.send();
  equal(response.status, 200);
  const html = await response.body.text();
  const action = /<button[^>]+formaction="([^"]+)"/i.exec(html)?.[1];
  return {
    session: sessionOf(response)!,
    action: action?.replaceAll("&amp;", "&") ?? `/login/${token}`,
  };
}

function press({ session, action }: { session: string; action: string }) {
  return app()
    .POST(action)
    .header("Cookie", `session=${session}`)
    .header("Sec-Fetch-Site", "same-origin")
    .header("Origin", "https://gutentype.app")
    .send();
}

/** Who a browser with this session cookie is signed in as. */
async function who(session: string | null) {
  const response = await app()
    .GET("/__tests_only_who__")
    .header("Cookie", `session=${session}`)
    .send();
  const { id } = await response.body.json<{ id?: number }>();
  return id == null ? null : (await User.findById(id))?.email;
}

const signedIn = (response: HttpResponse) => {
  equal(response.status, 303);
  equal(response.headers.get("Location"), "/account");
};

test("two presses at the same moment both end signed in, with one account and no link left", async () => {
  const page = await open(await createLoginToken("reader@example.com"));
  equal(await who(page.session), null, "opening the link signs nobody in");
  const answers = await Promise.all([press(page), press(page), press(page)]);
  for (const answer of answers) {
    signedIn(answer);
    equal(await who(sessionOf(answer)), "reader@example.com");
  }
  equal(await who(page.session), "reader@example.com");
  deepEqual(await UserLoginRequest.query(), []);
  equal((await User.query().where({ email: "reader@example.com" })).length, 1);
});

test("a second press after the first is done signs in too", async () => {
  const page = await open(await createLoginToken("reader@example.com"));
  signedIn(await press(page));
  signedIn(await press(page));
  equal(await who(page.session), "reader@example.com");
});

test("someone already signed in ends as the link's owner after a double press", async () => {
  const token = await createLoginToken("reader@example.com");
  const before = app();
  const { id } = await findUser("user1@keybr.com");
  const old = await before.POST("/__tests_only_become__").send({ id });
  const page = await open(token, sessionOf(old));
  notEqual(
    page.session,
    sessionOf(old),
    "the page starts a session of its own",
  );
  equal(await who(page.session), "user1@keybr.com");
  for (const answer of await Promise.all([press(page), press(page)])) {
    signedIn(answer);
  }
  equal(await who(page.session), "reader@example.com");
});

test("the used link still fails in every other browser, its page opened before or after", async () => {
  const token = await createLoginToken("reader@example.com");
  const early = await open(token);
  const page = await open(token);
  signedIn(await press(page));
  const late = await open(token);
  for (const other of [early, late]) {
    equal((await press(other)).status, 403);
    equal(await who(other.session), null);
  }
  // The page's own address with another browser's session is another browser too.
  equal(
    (await press({ session: late.session, action: page.action })).status,
    403,
  );
});

test("a session the page did not start is never signed in: the press gets a new one", async () => {
  const planted = (await open(await createLoginToken("evil@example.com")))
    .session;
  const page = await open(await createLoginToken("reader@example.com"));
  const answer = await press({ session: planted, action: page.action });
  signedIn(answer);
  notEqual(sessionOf(answer), planted);
  equal(await who(sessionOf(answer)), "reader@example.com");
  equal(await who(planted), null);
});

test("after signing out, the used link does not sign in again", async () => {
  const page = await open(await createLoginToken("reader@example.com"));
  signedIn(await press(page));
  await app()
    .GET("/auth/logout")
    .header("Cookie", `session=${page.session}`)
    .send();
  equal((await press(page)).status, 403);
  equal(await who(page.session), null);
});

test("an expired link says so, pressed once or twice", async () => {
  const page = await open(await createLoginToken("reader@example.com"));
  await Model.knex()("user_login_request").update({
    created_at: new Date(Date.now() - 16 * 60 * 1000),
  });
  for (const answer of await Promise.all([press(page), press(page)])) {
    equal(answer.status, 403);
    match(await answer.body.text(), /already used|Invalid sign-in link/);
  }
  equal(await who(page.session), null);
});

test("an address that cannot be a link starts no session", async () => {
  const response = await app().GET("/login/xyz").send();
  equal(response.status, 200);
  equal(sessionOf(response), null);
});
