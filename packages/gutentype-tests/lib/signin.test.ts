import { deepEqual, equal, ok } from "node:assert/strict";
import { test } from "node:test";
import {
  consumeLoginToken,
  createLoginToken,
  liveLink,
  putLoginTokenBack,
} from "@gutentype/server";
import { UserLoginRequest } from "@keybr/database";
import { TestContext } from "./server-harness.ts";

new TestContext();

const email = "reader@example.com";

async function usedLink() {
  const madeAt = Date.now() - 60_000;
  const token = await createLoginToken(email, madeAt);
  ok(await consumeLoginToken(token));
  return { email, token, madeAt };
}

test("two simultaneous restores of a spent link put it back only once", async () => {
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
