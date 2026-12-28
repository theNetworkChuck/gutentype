/*
 * What `/privacy` says about unused sign-in links and the rate-limit hashes: both go at the next sign-in request, sent
 * or refused. Each way a request can be refused is tried with an old link and an old hash in the database.
 */
import { deepEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import { Application } from "@fastr/core";
import {
  createLoginToken,
  dayOf,
  mailCounter,
  mailPerDay,
  newAddressMailCounter,
  newAddressMailPerDay,
} from "@gutentype/server";
import { UserLoginRequest } from "@keybr/database";
import { Model } from "objection";
import {
  adultSignIn,
  bornYearsAgo,
  kMain,
  startApp,
  TestContext,
} from "./server-harness.ts";

const context = new TestContext();
const hourAgo = () => Date.now() - 61 * 60 * 1000;
const ask = async (body: object = adultSignIn("reader@example.com")) =>
  (
    await startApp(context.get(Application, kMain))
      .POST("/auth/login/register-email")
      .header("CF-Connecting-IP", "192.0.2.1")
      .send(body)
  ).status;

const ways: Record<string, () => Promise<number>> = {
  "the daily cap is reached": async () => {
    await Model.knex()("gutentype_counter").insert({
      name: mailCounter,
      day: dayOf(Date.now()),
      count: mailPerDay,
    });
    return ask();
  },
  "the mail settings are blank": async () => {
    const key = process.env.MAIL_KEY;
    process.env.MAIL_KEY = "";
    try {
      return await ask();
    } finally {
      process.env.MAIL_KEY = key;
    }
  },
  "the hourly limit is hit": async () => {
    for (let i = 0; i < 3; i++) await ask();
    await plant(); // Those three were answered, so the old rows are planted after them.
    return ask();
  },
  "the person is under 13": () =>
    ask({ ...adultSignIn("kid@example.com"), birthYear: bornYearsAgo(12) }),
};

async function plant() {
  await createLoginToken("old@example.com", hourAgo());
  await Model.knex()("gutentype_sign_in_attempt").insert({
    email_hash: "old",
    ip_hash: "old",
    created_at: hourAgo(),
  });
}

const old = async () => [
  ...(await Model.knex()("user_login_request").where({
    email: "old@example.com",
  })),
  ...(await Model.knex()("gutentype_sign_in_attempt").where({
    email_hash: "old",
  })),
];

const expected = [503, 503, 429, 400];
for (const [i, [name, request]] of Object.entries(ways).entries()) {
  test(`an old link and an old hash are deleted when ${name}`, async () => {
    await plant();
    equal((await old()).length, 2);
    equal(await request(), expected[i]);
    deepEqual(await old(), []);
  });
}

test("a link that still works stays", async () => {
  await createLoginToken("other@example.com");
  equal(await ask(), 200);
  equal(
    (
      await Model.knex()("user_login_request").where({
        email: "other@example.com",
      })
    ).length,
    1,
  );
});

test("a suppressed request clears expired rows without replacing a working link", async () => {
  await plant();
  const email = "reader@example.com";
  const token = await createLoginToken(email);
  const day = dayOf(Date.now());
  await Model.knex()("gutentype_counter").insert([
    { name: mailCounter, day, count: newAddressMailPerDay },
    { name: newAddressMailCounter, day, count: newAddressMailPerDay },
  ]);
  context.mailer.dump();
  const status = await ask();
  deepEqual(await old(), []);
  const links = await UserLoginRequest.query().where({ email });
  equal(links.length, 1);
  equal(links[0].accessToken === token, true);
  deepEqual(context.mailer.dump(), []);
  equal(status, 200);
});
