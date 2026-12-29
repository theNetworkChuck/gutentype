import { deepEqual, equal, ok } from "node:assert/strict";
import { test } from "node:test";
import { signInErrorText } from "@gutentype/pages/lib/account/signin.ts";
import {
  checkSignInRate,
  consumeLoginToken,
  createLoginToken,
  linkLifetimeMs,
  liveLink,
  putLoginTokenBack,
} from "@gutentype/server";
import { DataDir } from "@keybr/config";
import { UserLoginRequest } from "@keybr/database";
import { TestContext } from "./server-harness.ts";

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
  ok(await consumeLoginToken(token));
  return { dataDir: context.get(DataDir), email, token, madeAt };
}

const ask = (now: number, address = email) =>
  checkSignInRate(context.get(DataDir), address, "192.0.2.1", { now });

test("ISC-140: no retained request for the address means no restore", async () => {
  const old = await usedLink();
  equal(await putLoginTokenBack(old), false);
  equal(await liveLink(old.token), null);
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
