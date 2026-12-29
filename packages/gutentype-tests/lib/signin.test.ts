import { deepEqual, equal, notEqual, ok, rejects } from "node:assert/strict";
import { test, type TestContext as NodeTestContext } from "node:test";
import { Application } from "@fastr/core";
import { type SessionOptions, type Store } from "@fastr/middleware-session";
import { signInErrorText } from "@gutentype/pages/lib/account/signin.ts";
import {
  accountHeader,
  checkSignInRate,
  consumeLoginToken,
  createLoginToken,
  finishLoginToken,
  linkLifetimeMs,
  liveLink,
  purgeUser,
  putLoginTokenBack,
  takeSignInMail,
} from "@gutentype/server";
import { DataDir } from "@keybr/config";
import { User, UserLoginRequest } from "@keybr/database";
import { kMain, startApp, TestContext } from "./server-harness.ts";

const context = new TestContext();

const email = "reader@example.com";

test("ISC-144: all three mail errors give a next step without Google when it is off or unknown", () => {
  for (const google of [false, undefined]) {
    deepEqual(
      [400, 429, 503].map((status) =>
        signInErrorText({ status }, Date.now(), google),
      ),
      [
        "The email could not be sent. Check the address and try again.",
        "Too many sign-in links were asked for. Try again in an hour.",
        "The email could not be sent. Try again later.",
      ],
    );
  }
});

async function usedLink(madeAt = Date.now() - 60_000) {
  const token = await createLoginToken(email, madeAt);
  const used = await consumeLoginToken(token);
  ok(used);
  return { dataDir: context.get(DataDir), ...used };
}

const ask = (now: number, address = email) =>
  checkSignInRate(context.get(DataDir), address, "192.0.2.1", { now });

test("ISC-178: a stalled save cannot restore a link after deletion and sign-in to a new account at the same address", async (t) => {
  await checkDeletion(t, "during save");
});

test("ISC-178: deletion between spending the link and looking up its account leaves it spent after a replacement signs in", async (t) => {
  await checkDeletion(t, "before login");
});

test("ISC-178: deletion between reserving the send and issuing the link leaves it spent after a replacement signs in", async (t) => {
  await checkDeletion(t, "before issue");
});

async function checkDeletion(
  t: NodeTestContext,
  when: "before issue" | "before login" | "during save",
) {
  const original = await User.login(email);
  const app = () => startApp(context.get(Application, kMain));
  const other = app();
  await other.become(original.id!);
  const remove = async () => {
    const deleted = await other
      .DELETE("/_/account")
      .header(accountHeader, original.toDetails().id)
      .send();
    equal(deleted.status, 204);
    equal(await User.findById(original.id!), null);
  };
  const reserve = async () =>
    equal(await takeSignInMail(context.get(DataDir), email, "192.0.2.1"), null);
  const press = (browser: ReturnType<typeof app>, token: string) =>
    browser
      .POST(`/login/${token}`)
      .header("Sec-Fetch-Site", "same-origin")
      .send();

  await reserve();
  if (when === "before issue") await remove();
  const old = await createLoginToken(email);
  if (when === "before login") {
    const login = User.login.bind(User);
    t.mock.method(
      User,
      "login",
      async (address: string) => {
        equal(await liveLink(old), null);
        await remove();
        return login(address);
      },
      { times: 1 },
    );
  }

  // The replacement can sign in to the same account as the stalled press.
  // Fail the first save and its retry only after the replacement is finished.
  const store = context.get<SessionOptions>("sessionOptions").store as Store;
  const save = store.store.bind(store);
  const stalled = Promise.withResolvers<unknown>();
  const release = Promise.withResolvers<void>();
  let holding = false;
  let failing = false;
  const holdSave: Store["store"] = async (id, value) => {
    if (!holding) {
      holding = true;
      stalled.resolve(value.data.userId);
      await release.promise;
      failing = true;
    }
    if (failing) throw new Error("Session save failed");
    return save(id, value);
  };
  const saving = t.mock.method(store, "store", holdSave);
  const first = press(app(), old);
  try {
    const firstId = await Promise.race([
      stalled.promise,
      first.then(() => {
        throw new Error("First press did not reach the save");
      }),
    ]);
    equal(await liveLink(old), null);
    equal(firstId, (await User.findByEmail(email))?.id);
    if (when === "during save") {
      equal(firstId, original.id);
      await remove();
    } else {
      notEqual(firstId, original.id);
    }

    await reserve();
    const newer = await createLoginToken(email);
    const replacement = app();
    equal((await press(replacement, newer)).status, 303);
    equal(await replacement.who(), email);
    const replacementId = (await User.findByEmail(email))?.id;
    notEqual(replacementId, original.id);
    if (when !== "during save") equal(replacementId, firstId);
    equal(await liveLink(newer), null);
  } finally {
    release.resolve();
  }
  const failed = await first;
  saving.mock.restore();
  equal(failed.status, 503);
  const retry = app();
  const refused = await press(retry, old);
  equal(refused.status, 403);
  ok((await refused.body.text()).includes("was replaced by a newer one"));
  equal(await retry.who(), null);
  equal(await liveLink(old), null);
  equal(await UserLoginRequest.findByEmail(email), null);
  ok((await failed.body.text()).includes("This link no longer works"));
}

test("ISC-178: a pending save cannot sign in or finish a later press of the same link", async () => {
  await ask(Date.now());
  const first = await usedLink(Date.now());
  equal(await liveLink(first.claim), null);
  equal(await consumeLoginToken(first.claim), null);
  equal(await putLoginTokenBack(first), true);
  const next = await consumeLoginToken(first.token);
  ok(next);
  await finishLoginToken(first.claim);
  equal(await putLoginTokenBack(first), false);
  equal(await liveLink(first.token), null);
  equal(await putLoginTokenBack({ dataDir: first.dataDir, ...next }), true);
});

test("ISC-178: account lookup failure clears the pending row", async (t) => {
  const token = await createLoginToken(email);
  t.mock.method(User, "login", async () => {
    throw new Error("Lookup failed");
  });
  await rejects(consumeLoginToken(token), /Lookup failed/);
  equal(await UserLoginRequest.findByEmail(email), null);
});

test("ISC-178: a new send reservation cannot restore a deleted account's link", async () => {
  await ask(Date.now());
  const old = await usedLink(Date.now());
  await purgeUser(old.dataDir, { email, id: old.userId });
  await ask(Date.now());
  equal(await putLoginTokenBack(old), false);
  equal(await liveLink(old.token), null);
  equal(await User.findByEmail(email), null);
});

test("ISC-140: no retained request for the address means no restore", async () => {
  const old = await usedLink();
  equal(await putLoginTokenBack(old), false);
  equal(await liveLink(old.token), null);
  equal(await UserLoginRequest.findByEmail(email), null);
});

test("ISC-140: another address and a refused request do not count as a second send", async () => {
  const madeAt = Date.now() - 60_000;
  await ask(madeAt - 1);
  const old = await usedLink(madeAt);
  await ask(madeAt + 1, "another@example.com");
  await checkSignInRate(old.dataDir, email, "192.0.2.1", {
    now: madeAt + 2,
    takeDaily: async () => false,
  });
  equal(await putLoginTokenBack(old), true);
  equal((await liveLink(old.token))?.madeAt, madeAt);
});

test("ISC-140: all retained records count until they are deleted", async () => {
  const madeAt = Date.now() - 60_000;
  await ask(madeAt - 60 * 60 * 1000);
  await ask(madeAt - 1);
  const old = await usedLink(madeAt);
  equal(await putLoginTokenBack(old), false);
  equal(await liveLink(old.token), null);
});

test("ISC-140: even one millisecond later, a new request wins before its link is written", async () => {
  const madeAt = Date.now() - 60_000;
  await ask(madeAt - 1);
  const old = await usedLink(madeAt);
  await ask(madeAt + 1, "Reader@Example.com");
  equal(await putLoginTokenBack(old), false);
  equal(await liveLink(old.token), null);
});

test("ISC-140: two accepted requests in the issuance millisecond leave the older link spent", async () => {
  const madeAt = Date.now() - 60_000;
  await ask(madeAt);
  const old = await usedLink(madeAt);
  await ask(madeAt);
  const newer = await usedLink(madeAt);
  equal(await putLoginTokenBack(old), false);
  equal(await liveLink(old.token), null);
  equal(await liveLink(newer.token), null);
});

test("a save that stalls past the link's lifetime cannot restore it", async (t) => {
  await ask(Date.now() - 61_000);
  const old = await usedLink();
  t.mock.method(Date, "now", () => old.madeAt + linkLifetimeMs);
  equal(await putLoginTokenBack(old), false);
  equal(await UserLoginRequest.findByEmail(email), null);
});

test("two simultaneous restores of a spent link put it back only once", async () => {
  await ask(Date.now() - 61_000);
  const old = await usedLink();
  const restored = await Promise.all([
    putLoginTokenBack(old),
    putLoginTokenBack(old),
  ]);
  deepEqual(restored.sort(), [false, true]);
  equal((await UserLoginRequest.query().where({ email })).length, 1);
  equal((await liveLink(old.token))?.madeAt, old.madeAt);
});

test("a fresh link wins a race with restoring a used one in either order", async () => {
  await ask(Date.now() - 61_000);
  for (const restoreFirst of [true, false]) {
    const old = await usedLink();
    const restore = () => putLoginTokenBack(old);
    const issue = () => createLoginToken(email);
    const newer = restoreFirst
      ? (await Promise.all([restore(), issue()]))[1]
      : (await Promise.all([issue(), restore()]))[0];
    equal((await UserLoginRequest.query().where({ email })).length, 1);
    equal(await liveLink(old.token), null);
    equal((await liveLink(newer))?.email, email);
  }
});

test("two simultaneous issues leave only one usable link", async () => {
  const links = await Promise.all([
    createLoginToken(email),
    createLoginToken(email),
  ]);
  const live = await Promise.all(links.map((token) => liveLink(token)));
  equal(live.filter(Boolean).length, 1);
});

test("a press that read the old link cannot consume a replacement", async (t) => {
  const old = await createLoginToken(email);
  const find = UserLoginRequest.findByAccessToken.bind(UserLoginRequest);
  let newer = "";
  t.mock.method(
    UserLoginRequest,
    "findByAccessToken",
    async (token: string) => {
      const request = await find(token);
      if (token === old) newer = await createLoginToken(email);
      return request;
    },
  );
  equal(await consumeLoginToken(old), null);
  equal((await liveLink(newer))?.email, email);
});
