import { deepEqual, equal, rejects } from "node:assert/strict";
import { test } from "node:test";
import { Application } from "@fastr/core";
import {
  checkSignInRate,
  counterTable,
  dayOf,
  mailCounter,
  mailPerDay,
  signInAttemptTable,
  signInEmailHash,
  takeSignInMail,
  TooManyRequestsError,
} from "@gutentype/server";
import { DataDir } from "@keybr/config";
import { Model } from "objection";
import { adultSignIn, kMain, startApp, TestContext } from "./server-harness.ts";

const context = new TestContext();
const start = Date.UTC(2026, 0, 1, 12);
const minute = 60_000;
const address = "reader@example.com";
const network = "192.0.2.1";

function ask(now: number, email = address, ip = network) {
  return checkSignInRate(context.get(DataDir), email, ip, { now });
}

function signInRequests() {
  const request = startApp(context.get(Application, kMain));
  return async (email: string, ip = network) => {
    const response = await request
      .POST("/auth/login/register-email")
      .header("CF-Connecting-IP", ip)
      .send(adultSignIn(email));
    await response.body.text();
    return response.status;
  };
}

async function dailyCounts() {
  return (await Model.knex()(counterTable).orderBy("count").pluck("count")).map(
    Number,
  );
}

test("a network out of daily requests cannot block mail to someone on another network", async (t) => {
  t.mock.method(Date, "now", () => start);
  context.mailer.dump();
  const send = signInRequests();
  for (let i = 0; i < 10; i++) {
    equal(await send(`other${i}@example.com`), 200);
  }
  equal(context.mailer.dump().length, 10);
  const first = await Model.knex()(signInAttemptTable).first();
  for (let i = 0; i < 3; i++) equal(await send(address), 503);
  deepEqual(context.mailer.dump(), []);

  equal(await send(address, "198.51.100.1"), 200);
  deepEqual(
    context.mailer.dump().map(({ to }) => to),
    [address],
  );
  const rows = await Model.knex()(signInAttemptTable);
  const hash = await signInEmailHash(context.get(DataDir), address);
  equal(rows.filter((row) => row.email_hash === hash).length, 1);
  const refused = rows.filter((row) => row.email_hash === "");
  equal(refused.length, 3);
  for (const row of refused) {
    equal(Number(row.created_at), start);
    equal(row.ip_hash, first.ip_hash);
  }
});

test("a send attempt still counts if the mail service fails", async (t) => {
  t.mock.method(Date, "now", () => start);
  const mail = t.mock.method(context.mailer, "sendMail", async () => {
    throw new Error("Delivery failed");
  });
  const send = signInRequests();
  for (let i = 0; i < 3; i++) equal(await send(address), 503);
  equal(await send(address), 429);
  equal(mail.mock.callCount(), 3);
  const hash = await signInEmailHash(context.get(DataDir), address);
  const hashes = await Model.knex()(signInAttemptTable).pluck("email_hash");
  deepEqual(hashes.sort(), ["", hash, hash, hash]);
  deepEqual(await dailyCounts(), [3, 3, 4]);
});

test("the daily address limit leaves the hourly email hash empty and still charges the network", async (t) => {
  let now = start;
  t.mock.method(Date, "now", () => now);
  const dataDir = context.get(DataDir);
  const take = () => takeSignInMail(dataDir, address, network);
  for (let i = 0; i < 3; i++) equal(await take(), null);
  now += 61 * minute;
  for (let i = 0; i < 2; i++) equal(await take(), null);
  equal(await take(), "address");

  const knex = Model.knex();
  const hashes = await knex(signInAttemptTable)
    .where({ created_at: now })
    .pluck("email_hash");
  const hash = await signInEmailHash(dataDir, address);
  deepEqual(hashes.sort(), ["", hash, hash]);
  deepEqual(await dailyCounts(), [5, 5, 6]);
});

test("only the winner of the last site send keeps its hourly email hash, even in the same millisecond", async (t) => {
  t.mock.method(Date, "now", () => start);
  const knex = Model.knex();
  await knex(counterTable).insert({
    name: mailCounter,
    day: dayOf(start),
    count: mailPerDay - 1,
  });
  const dataDir = context.get(DataDir);
  const take = () => takeSignInMail(dataDir, address, network);
  const results = await Promise.all([take(), take()]);
  deepEqual(results.sort(), [null, "site"]);
  const hashes = await knex(signInAttemptTable).pluck("email_hash");
  deepEqual(hashes.sort(), ["", await signInEmailHash(dataDir, address)]);
  deepEqual(await dailyCounts(), [2, 2, mailPerDay]);
});

test("the network spends all ten daily and twenty hourly requests including refusals", async (t) => {
  t.mock.method(Date, "now", () => start);
  const take = (email: string) =>
    takeSignInMail(context.get(DataDir), email, network);
  for (let i = 0; i < 3; i++) equal(await take(address), null);
  for (let i = 3; i < 10; i++) {
    await rejects(take(address), TooManyRequestsError);
  }
  for (let i = 10; i < 20; i++) {
    equal(await take(`other${i}@example.com`), "network");
  }
  await rejects(take("next@example.com"), TooManyRequestsError);
  const knex = Model.knex();
  const rows = await knex(signInAttemptTable);
  equal(rows.filter((row) => row.ip_hash === rows[0].ip_hash).length, 21);
  equal(rows.filter((row) => row.email_hash === "").length, 18);
  deepEqual(await dailyCounts(), [3, 3, 10]);
});

test("retries every 15 minutes cannot extend the hour since the last accepted request", async () => {
  for (let i = 0; i < 3; i++) await ask(start);
  for (const minutes of [0, 15, 30, 45]) {
    await rejects(ask(start + minutes * minute), TooManyRequestsError);
  }
  await rejects(ask(start + 60 * minute - 1), TooManyRequestsError);
  await ask(start + 60 * minute, address, "198.51.100.1");
});

test("the fourth request is refused and stores only the requesting network hash and time", async () => {
  await ask(start);
  await ask(start + minute, address, "192.0.2.2");
  await ask(start + 2 * minute, address, "192.0.2.3");
  await rejects(
    ask(start + 3 * minute, "Reader@Example.com"),
    TooManyRequestsError,
  );
  const rows = await Model.knex()(signInAttemptTable).orderBy("created_at");
  equal(rows.length, 4);
  const refused = rows[3];
  deepEqual(Object.keys(refused).sort(), [
    "created_at",
    "email_hash",
    "ip_hash",
  ]);
  equal(Number(refused.created_at), start + 3 * minute);
  equal(refused.ip_hash, rows[0].ip_hash);
  equal(refused.email_hash, "");
});

test("all refusals count against the network without spending another address's allowance", async () => {
  for (let i = 0; i < 3; i++) await ask(start);
  for (let i = 3; i < 20; i++) {
    await rejects(ask(start + minute), TooManyRequestsError);
  }
  const other = "other@example.com";
  await rejects(ask(start + 2 * minute, other), TooManyRequestsError);
  const rows = await Model.knex()(signInAttemptTable);
  equal(rows.filter((row) => row.ip_hash === rows[0].ip_hash).length, 21);
  for (let i = 0; i < 3; i++) await ask(start + 3 * minute, other, "192.0.2.2");
});

test("concurrent requests share exactly three address slots", async () => {
  const results = await Promise.allSettled(
    Array.from({ length: 8 }, (_, i) =>
      ask(start, address, `192.0.2.${i + 1}`),
    ),
  );
  equal(results.filter((r) => r.status === "fulfilled").length, 3);
  for (const result of results) {
    if (result.status === "rejected") {
      equal(result.reason instanceof TooManyRequestsError, true);
    }
  }
});
