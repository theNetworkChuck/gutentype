/*
 * ISC-126: a double press on the sign-in link's button signs the person in once and shows no error. The browser drops
 * the first press's answer, its cookies included. Both presses may carry a cookie set by another tab since the page
 * opened. The link itself stays single-use (ISC-67): a press from any other browser is refused, and so is one that
 * did not come from the page (ISC-78, in signin-link.test.ts).
 */
import { deepEqual, equal, match, notEqual, ok } from "node:assert/strict";
import { readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { type HttpResponse } from "@fastr/client";
import { Application } from "@fastr/core";
import { type SessionOptions, type Store } from "@fastr/middleware-session";
import {
  checkSignInRate,
  consumeLoginToken,
  createLoginToken,
  liveLink,
  putLoginTokenBack,
  sessionsPerLink,
} from "@gutentype/server";
import { DataDir } from "@keybr/config";
import { User, UserLoginRequest } from "@keybr/database";
import { Model } from "objection";
import {
  adultSignIn,
  findUser,
  kMain,
  startApp,
  TestContext,
  tokenFromText,
} from "./server-harness.ts";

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
    session: (sessionOf(response) ?? session)!,
    action: action?.replaceAll("&amp;", "&") ?? `/login/${token}`,
  };
}

function press({
  session,
  action,
}: {
  session: string | null;
  action: string;
}) {
  let request = app().POST(action);
  if (session != null) request = request.header("Cookie", `session=${session}`);
  return request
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
  // More than two: every press but the first waits, and those must not trip over each other either.
  const answers = await Promise.all(
    Array.from({ length: 6 }, () => press(page)),
  );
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

for (const earlier of [0, sessionsPerLink]) {
  test(`ISC-126: double pressing in tab A after tab B opened the link, with ${earlier} earlier opens`, async () => {
    const token = await createLoginToken("reader@example.com");
    for (let i = 0; i < earlier; i++) await open(token);
    const a = await open(token);
    const b = await open(token, a.session);
    const otherBrowser = await open(token);
    // The tabs share a cookie jar. Only the second POST response reaches the browser.
    const click = { action: a.action, session: b.session };
    const answers = await Promise.all([press(click), press(click)]);
    deepEqual(answers.map(({ status }) => status).sort(), [303, 303]);
    const current = sessionOf(answers[1]) ?? b.session;
    for (const answer of answers) {
      signedIn(answer);
      equal(sessionOf(answer) ?? b.session, current);
    }
    ok(current !== a.session && current !== b.session);
    equal(await who(current), "reader@example.com");
    equal(await who(a.session), null);
    equal(await who(b.session), null);
    equal(await liveLink(token), null);
    equal(
      (await User.query().where({ email: "reader@example.com" })).length,
      1,
    );
    signedIn(await press({ ...a, session: current }));
    equal((await press({ ...a, session: otherBrowser.session })).status, 403);
    equal(await who(otherBrowser.session), null);
    await app()
      .GET("/auth/logout")
      .header("Cookie", `session=${current}`)
      .send();
    equal((await press(click)).status, 403);
    equal(await who(current), null);
  });
}

test("closing the confirmation page leaves a signed-in session and its expiry untouched", async () => {
  const { id } = await User.login("before@example.com");
  const previous = sessionOf(
    await app().POST("/__tests_only_become__").send({ id }),
  )!;
  const store = context.get<SessionOptions>("sessionOptions").store as Store;
  // Make the session old enough that the usual rolling store would really write it back.
  const saved = (await store.load(previous))!;
  const before = { ...saved, expires: saved.expires! - 3600 };
  await store.store(previous, before);
  const files = await sessionFiles();
  const token = await createLoginToken("reader@example.com");
  for (const link of [token, "invalid"]) {
    const response = await app()
      .GET(`/login/${link}`)
      .header("Cookie", `session=${previous}`)
      .send();
    equal(response.status, 200);
    ok(response.headers.get("Set-Cookie") == null);
    deepEqual(await store.load(previous), before);
    deepEqual(await sessionFiles(), files);
  }
  ok(await liveLink(token));
  equal(await who(previous), "before@example.com");
  ok(
    (await store.load(previous))!.expires! > before.expires,
    "ordinary visits still renew the session",
  );
});

test("a sixth open while signed in gives that page its own proof", async () => {
  const token = await createLoginToken("reader@example.com");
  for (let i = 0; i < 5; i++) await open(token);
  const { id } = await User.login("before@example.com");
  const previous = sessionOf(
    await app().POST("/__tests_only_become__").send({ id }),
  )!;
  const page = await open(token, previous);
  const other = await open(token, previous);
  equal(page.session, previous);
  equal(other.session, previous);
  ok(page.action !== other.action);
  ok(!page.action.includes(previous));
  const [first, second] = await Promise.all([press(page), press(page)]);
  signedIn(first);
  signedIn(second);
  const current = sessionOf(second);
  ok(current && current !== previous);
  equal(sessionOf(first), current);
  equal(await who(current), "reader@example.com");
  equal(await who(previous), null);
  equal((await press(other)).status, 403);
});

test("someone already signed in ends as the link's owner after a double press", async () => {
  const token = await createLoginToken("reader@example.com");
  const before = app();
  const { id } = await findUser("user1@keybr.com");
  const old = await before.POST("/__tests_only_become__").send({ id });
  const page = await open(token, sessionOf(old));
  equal(page.session, sessionOf(old));
  equal(await who(page.session), "user1@keybr.com");
  const answers = await Promise.all([press(page), press(page)]);
  const current = sessionOf(answers[1]);
  ok(current);
  notEqual(current, page.session);
  for (const answer of answers) {
    signedIn(answer);
    equal(sessionOf(answer), current);
  }
  equal(await who(current), "reader@example.com");
  equal(await who(page.session), null);
  // The first response may already have delivered its cookie, or neither request received it yet.
  signedIn(await press({ ...page, session: current }));
  signedIn(await press(page));
  await app().GET("/auth/logout").header("Cookie", `session=${current}`).send();
  equal((await press(page)).status, 403);
  equal(await who(current), null);
});

async function signedInPage() {
  const { id } = await User.login("before@example.com");
  const previous = sessionOf(
    await app().POST("/__tests_only_become__").send({ id }),
  )!;
  const token = await createLoginToken("reader@example.com");
  const page = await open(token, previous);
  equal(page.session, previous);
  return { page, token };
}

for (const change of ["signs out", "signs into a different account"] as const) {
  test(`ISC-126: double press after another tab ${change}`, async (t) => {
    const { page, token } = await signedInPage();
    let session: string | null = null;
    if (change === "signs out") {
      await app()
        .GET("/auth/logout")
        .header("Cookie", `session=${page.session}`)
        .send();
    } else {
      const other = await open(
        await createLoginToken("second@example.com"),
        page.session,
      );
      const switched = await press(other);
      signedIn(switched);
      session = sessionOf(switched);
      equal(await who(session), "second@example.com");
    }
    equal(await who(page.session), null);
    const click = { action: page.action, session };
    const answers = await Promise.all([press(click), press(click)]);
    deepEqual(answers.map(({ status }) => status).sort(), [303, 303]);
    const current = sessionOf(answers[1]);
    ok(current && current !== page.session && current !== session);
    for (const response of answers) {
      signedIn(response);
      equal(sessionOf(response), current);
    }
    equal(await who(current), "reader@example.com");
    if (session != null) equal(await who(session), null);
    equal(await liveLink(token), null);
    signedIn(await press({ ...page, session: current }));
    const now = Date.now;
    t.mock.method(Date, "now", () => now() + 60_000);
    const late = await press(click);
    equal(late.status, 403);
    equal(sessionOf(late), null);
    equal(await who(current), "reader@example.com");
  });
}

test("ISC-126: a retired cookie cannot recover the new session after the double press", async (t) => {
  const { page } = await signedInPage();
  const boundary = Math.ceil(Date.now() / 1500) * 1500;
  let clock = boundary - 5;
  t.mock.method(Date, "now", () => clock);
  const response = await press(page);
  signedIn(response);
  const current = sessionOf(response);
  ok(current && current !== page.session);
  equal(await who(page.session), null);
  clock += 10; // The second press is just across the interval boundary.
  const duplicate = await press(page);
  signedIn(duplicate);
  equal(sessionOf(duplicate), current);
  clock += 3000;
  const retired = await press(page);
  equal(retired.status, 403);
  equal(sessionOf(retired), null);
  clock += 120_000;
  equal(await who(current), "reader@example.com"); // Rolling renewal must not reopen the window.
  const late = await press(page);
  equal(late.status, 403);
  equal(sessionOf(late), null);
  equal(await who(current), "reader@example.com");
});

test("ISC-126: a button with no cookie still needs a same-origin press", async () => {
  const { page, token } = await signedInPage();
  await app()
    .GET("/auth/logout")
    .header("Cookie", `session=${page.session}`)
    .send();
  for (const origin of [null, "null", "https://other.example"]) {
    let request = app().POST(page.action);
    if (origin != null) request = request.header("Origin", origin);
    const denied = await request.send();
    equal(denied.status, 403);
    equal(sessionOf(denied), null);
    ok(await liveLink(token));
  }
  const response = await press({ action: page.action, session: null });
  signedIn(response);
  equal(await who(sessionOf(response)), "reader@example.com");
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
    (await press({ session: early.session, action: page.action })).status,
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

test("a session id planted before the link was opened is never the signed-in one", async () => {
  const { id } = await findUser("user1@keybr.com");
  const theirs = await app().POST("/__tests_only_become__").send({ id });
  // One id the server never gave out, and one that is a live session of the person who planted it.
  for (const planted of ["PlantedByAttacker123", sessionOf(theirs)!]) {
    const page = await open(
      await createLoginToken("reader@example.com"),
      planted,
    );
    const answers = await Promise.all([press(page), press(page)]);
    const current = sessionOf(answers[1]);
    ok(current);
    notEqual(current, planted);
    for (const answer of answers) {
      signedIn(answer);
      equal(sessionOf(answer), current);
    }
    equal(await who(current), "reader@example.com");
    equal(await who(planted), null);
  }
});

const sessionFiles = async () => {
  const dir = context.get(DataDir).dataPath("sessions");
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
};

test("opening a link leaves one session file that holds nothing and expires in 14 days", async () => {
  const token = await createLoginToken("reader@example.com");
  await open(token);
  const before = await sessionFiles();
  await open(token);
  const added = (await sessionFiles()).filter((path) => !before.includes(path));
  equal(added.length, 1);
  const { expires, ...rest } = JSON.parse(await readFile(added[0], "utf8"));
  deepEqual(rest, { data: {} });
  const days = (expires - Date.now() / 1000) / (24 * 60 * 60);
  equal(Math.round(days), 14);
});

test("a link that is made up, used or expired leaves no session file", async () => {
  const used = await createLoginToken("reader@example.com");
  signedIn(await press(await open(used)));
  const expired = await createLoginToken("other@example.com");
  await Model.knex()("user_login_request").update({
    created_at: new Date(Date.now() - 16 * 60 * 1000),
  });
  const before = (await sessionFiles()).sort();
  for (const token of ["a".repeat(43), used, expired]) {
    equal((await open(token)).session, null);
  }
  deepEqual((await sessionFiles()).sort(), before);
});

test("one link leaves at most 5 empty files; later pages still have their own proof", async () => {
  const token = await createLoginToken("reader@example.com");
  const page = await open(token);
  const rest = await Promise.all(Array.from({ length: 8 }, () => open(token)));
  equal(new Set([page, ...rest].map(({ session }) => session)).size, 9);
  const before = (await sessionFiles()).sort();
  equal(before.length, sessionsPerLink);
  const later = await open(token);
  ok(later.session);
  ok(later.action.includes("?page="));
  deepEqual((await sessionFiles()).sort(), before);
  // The browser that opened it first, pressing twice.
  for (const answer of await Promise.all([press(page), press(page)])) {
    signedIn(answer);
  }
  equal(await who(page.session), "reader@example.com");

  // A browser that never returns a cookie still gets a fresh session on a single press.
  const other = await createLoginToken("other@example.com");
  for (let i = 0; i < 5; i++) await open(other);
  const answer = await app()
    .POST((await open(other)).action)
    .header("Sec-Fetch-Site", "same-origin")
    .send();
  signedIn(answer);
  equal(await who(sessionOf(answer)), "other@example.com");
});

test("past the 5, a planted session is still never the signed-in one", async () => {
  const token = await createLoginToken("reader@example.com");
  const planted = (await open(await createLoginToken("evil@example.com")))
    .session;
  for (let i = 0; i < 5; i++) await open(token);
  const page = await open(token, planted);
  notEqual(page.session, planted);
  for (const answer of await Promise.all([press(page), press(page)])) {
    signedIn(answer);
    equal(sessionOf(answer) ?? page.session, page.session);
  }
  equal(await who(page.session), "reader@example.com");
  equal(await who(planted), null);
});

test("a made-up link of the right shape sets no cookie and writes no session file", async () => {
  await open(await createLoginToken("reader@example.com")); // So the directory is there.
  const before = (await sessionFiles()).sort();
  for (const token of ["a".repeat(32), "Zz9_-".repeat(9), "b".repeat(64)]) {
    const response = await app().GET(`/login/${token}`).send();
    equal(response.status, 200);
    equal(response.headers.get("Set-Cookie"), null);
  }
  deepEqual((await sessionFiles()).sort(), before);
});

test("40 presses at the same moment all end signed in", async () => {
  for (let round = 0; round < 3; round++) {
    const page = await open(await createLoginToken("reader@example.com"));
    const answers = await Promise.all(
      Array.from({ length: 40 }, () => press(page)),
    );
    deepEqual(new Set(answers.map(({ status }) => status)), new Set([303]));
    equal(await who(page.session), "reader@example.com");
  }
});

for (const [name, kill] of Object.entries({
  "was used in another browser": async (token: string) => {
    signedIn(await press(await open(token)));
  },
  "passed 15 minutes": async (token: string) => {
    await UserLoginRequest.query()
      .where({ accessToken: token })
      .patch({ createdAt: new Date(Date.now() - 16 * 60 * 1000) });
  },
})) {
  test(`someone signed in is told when a link for another address ${name} after its page opened`, async () => {
    const token = await createLoginToken("reader@example.com");
    const { id } = await findUser("user1@keybr.com");
    const old = await app().POST("/__tests_only_become__").send({ id });
    const page = await open(token, sessionOf(old));
    await kill(token);
    equal((await press(page)).status, 403);
    equal((await press(page)).status, 403);
    equal(await who(page.session), "user1@keybr.com");
  });
}

test("a proof that is cut short, changed or not a proof at all is refused, never an error", async () => {
  const page = await open(await createLoginToken("reader@example.com"));
  signedIn(await press(page));
  const [path, proof] = page.action.split("?page=");
  const [first, second] = proof.split(".");
  for (const bad of [
    "",
    ".",
    first.slice(1),
    `${first}.`,
    `${first}.${second.slice(1)}`,
    `${second}.${first}`,
    `${first}.${"0".repeat(64)}`,
    "%C3%A9".repeat(64),
  ]) {
    const { status } = await press({ ...page, action: `${path}?page=${bad}` });
    equal(status, 403, bad);
  }
  signedIn(await press(page));
});

/** Holds the lock on this session's file, as a save that is under way in another worker does. */
async function lockSession(session: string) {
  const file = context
    .get(DataDir)
    .dataPath("sessions", session.slice(0, 2), `${session.slice(2)}.lock`);
  await writeFile(file, "");
  return () => rm(file);
}

test("a press that finds the session locked waits for it and signs in", async () => {
  const page = await open(await createLoginToken("reader@example.com"));
  const unlock = await lockSession(page.session);
  const answers = [press(page), press(page)];
  await delay(500);
  await unlock();
  for (const answer of await Promise.all(answers)) signedIn(answer);
  equal(await who(page.session), "reader@example.com");
});

test("a session already signed in needs no lock: a later press goes on to the account", async () => {
  const page = await open(await createLoginToken("reader@example.com"));
  signedIn(await press(page));
  const unlock = await lockSession(page.session);
  try {
    signedIn(await press(page));
  } finally {
    await unlock();
  }
});

test("a lock that never opens does not use the link up for nothing: the press signs in under a new session", async () => {
  const page = await open(await createLoginToken("reader@example.com"));
  const unlock = await lockSession(page.session);
  try {
    const answer = await press(page);
    signedIn(answer);
    notEqual(sessionOf(answer), page.session);
    equal(await who(sessionOf(answer)), "reader@example.com");
  } finally {
    await unlock();
  }
});

async function requestLink() {
  const response = await app()
    .POST("/auth/login/register-email")
    .send(adultSignIn("reader@example.com"));
  equal(response.status, 200);
  const [sent] = context.mailer.dump();
  return tokenFromText(sent.text ?? "");
}

test("ISC-140: a stalled save cannot restore a link after its replacement was used", async () => {
  await checkStalledSave(await requestLink(), requestLink);
});

test("ISC-140: both requests reserve before either link is made, then the replacement is used during the first save", async () => {
  const email = "reader@example.com";
  const dataDir = context.get(DataDir);
  const madeAt = Date.now() - 1000;
  await Promise.all([
    checkSignInRate(dataDir, email, "192.0.2.1", { now: madeAt - 2 }),
    checkSignInRate(dataDir, email, "192.0.2.2", { now: madeAt - 1 }),
  ]);
  const token = await createLoginToken(email, madeAt);
  await checkStalledSave(token, () => createLoginToken(email));
});

async function checkStalledSave(
  token: string,
  issueReplacement: () => Promise<string>,
) {
  const page = await open(token);
  const store = context.get<SessionOptions>("sessionOptions").store as Store;
  const save = store.store;
  const stalled = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  let failing = false;
  store.store = async (id, value) => {
    if (id === page.session) {
      stalled.resolve();
      await release.promise;
      failing = true; // The first press also retries under a fresh id.
    }
    if (failing) throw new Error("Session save failed");
    await save.call(store, id, value);
  };
  const first = press(page);
  let text: string;
  try {
    await Promise.race([
      stalled.promise,
      first.then(() => {
        throw new Error("First press did not reach the save");
      }),
    ]);
    equal(await liveLink(token), null);
    const newer = await issueReplacement();
    const signed = await press(await open(newer));
    signedIn(signed);
    equal(await who(sessionOf(signed)), "reader@example.com");
    equal(await liveLink(newer), null);
    release.resolve();
    const failed = await first;
    equal(failed.status, 503);
    text = await failed.body.text();
  } finally {
    release.resolve();
    store.store = save;
  }
  equal((await press(page)).status, 403);
  equal(await liveLink(token), null);
  equal(await who(page.session), null);
  ok(text.includes("This link no longer works"));
}

test("ISC-140: after two requests in the hour a failed save leaves even the latest link spent", async (t) => {
  await requestLink();
  const token = await requestLink();
  const page = await open(token);
  const store = context.get<SessionOptions>("sessionOptions").store as Store;
  const save = t.mock.method(store, "store", async () => {
    throw new Error("Session save failed");
  });
  const failed = await press(page);
  save.mock.restore();
  equal(failed.status, 503);
  const text = await failed.body.text();
  equal((await press(page)).status, 403);
  equal(await who(page.session), null);
  equal(await liveLink(token), null);
  ok(text.includes("This link no longer works"));
});

test("ISC-140: after a single request the failed save leaves the link usable once", async () => {
  const token = await requestLink();
  const page = await open(token);
  const store = context.get<SessionOptions>("sessionOptions").store as Store;
  const { store: save } = store;
  store.store = async () => {
    await delay(200);
    throw Object.assign(new Error("No space left on device"), {
      code: "ENOSPC",
    });
  };
  try {
    // The second waits for the first, and must not call the link used when the first has put it back.
    for (const answer of await Promise.all([press(page), press(page)])) {
      equal(answer.status, 503);
      const text = await answer.body.text();
      match(text, /Your link still works/);
      ok(!text.includes("ENOSPC") && !text.includes("No space"));
      equal(sessionOf(answer), null);
    }
  } finally {
    store.store = save;
  }
  equal(await who(page.session), null);
  signedIn(await press(page));
  equal(await who(page.session), "reader@example.com");
  equal((await press(await open(token))).status, 403, "and works once");
});

test("a link put back is as old as it was, and never beside a newer one", async () => {
  const madeAt = Date.now() - 14 * 60 * 1000;
  await checkSignInRate(
    context.get(DataDir),
    "reader@example.com",
    "192.0.2.1",
    { now: madeAt - 1 },
  );
  const token = await createLoginToken("reader@example.com", madeAt);
  const user = await consumeLoginToken(token);
  ok(user);
  const old = {
    dataDir: context.get(DataDir),
    email: "reader@example.com",
    userId: user.id!,
    token,
    madeAt,
  };
  equal(await putLoginTokenBack(old), true);
  equal((await liveLink(token))?.madeAt, madeAt);
  equal(await liveLink(token, madeAt + 15 * 60 * 1000), null);
  await consumeLoginToken(token);
  const newer = await createLoginToken("reader@example.com");
  equal(await putLoginTokenBack(old), false);
  deepEqual(
    (await UserLoginRequest.query()).map(({ accessToken }) => accessToken),
    [newer],
  );
});

test("on the sixth open both presses sign in once even if the first answer is lost", async () => {
  const token = await createLoginToken("reader@example.com");
  for (let i = 0; i < 5; i++) await open(token);
  const page = await open(token);
  equal(await who(page.session), null);
  equal((await sessionFiles()).length, sessionsPerLink);
  const [first, second] = await Promise.all([press(page), press(page)]);
  signedIn(first);
  signedIn(second);
  equal(await who(sessionOf(second) ?? page.session), "reader@example.com");
  equal(sessionOf(first) ?? page.session, sessionOf(second) ?? page.session);
  equal(await liveLink(token), null);
  equal((await User.query().where({ email: "reader@example.com" })).length, 1);
  equal((await sessionFiles()).length, sessionsPerLink + 1);
  equal((await press(await open(token))).status, 403);
});

test("a later page's proof is good only with its own cookie, and never after logout", async () => {
  const token = await createLoginToken("reader@example.com");
  for (let i = 0; i < 12; i++) await open(token);
  const other = await open(token);
  const page = await open(token);
  signedIn(await press(page));
  signedIn(await press(page));
  equal((await press({ ...page, session: other.session })).status, 403);
  equal((await press(other)).status, 403);
  equal(await who(other.session), null);
  await app()
    .GET("/auth/logout")
    .header("Cookie", `session=${page.session}`)
    .send();
  equal((await press(page)).status, 403);
  equal(await who(page.session), null);
});

test("without the page proof a used link still explains how to start over", async () => {
  const token = await createLoginToken("reader@example.com");
  signedIn(await press(await open(token)));
  const second = await press(await open(token));
  equal(second.status, 403);
  const text = await second.body.text();
  match(
    text,
    /If you pressed the button twice just now, you may already be signed in: look at the account page/,
  );
  match(text, /If not, enter your email again to get a new link/);
});
