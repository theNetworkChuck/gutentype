import { deepEqual, equal, rejects } from "node:assert/strict";
import { test } from "node:test";
import {
  checkSignInRate,
  signInAttemptTable,
  TooManyRequestsError,
} from "@gutentype/server";
import { DataDir } from "@keybr/config";
import { Model } from "objection";
import { TestContext } from "./server-harness.ts";

const context = new TestContext();
const start = Date.UTC(2026, 0, 1, 12);
const minute = 60_000;
const address = "reader@example.com";
const network = "192.0.2.1";

function ask(now: number, email = address, ip = network) {
  return checkSignInRate(context.get(DataDir), email, ip, { now });
}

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
