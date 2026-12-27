/*
 * ISC-58, ISC-132: one network (an IPv4 address, or an IPv6 /56, which is what one home is given) has a small share
 * of the day's sign-in emails, so no single stranger can use the day up and lock everyone else out.
 */
import { deepEqual, equal, ok } from "node:assert/strict";
import { test } from "node:test";
import { Application } from "@fastr/core";
import * as gt from "@gutentype/server";
import { DataDir } from "@keybr/config";
import { Model } from "objection";
import { adultSignIn, kMain, startApp, TestContext } from "./server-harness.ts";

const context = new TestContext();
let n = 0;

async function ask(ip: string, request: ReturnType<typeof startApp>) {
  const response = await request
    .POST("/auth/login/register-email")
    .header("CF-Connecting-IP", ip)
    .send(adultSignIn(`person${n++}@example.com`));
  return response.status;
}

test("90 requests from one /56 leave the door open for a person on another network", async () => {
  context.mailer.dump();
  const request = startApp(context.get(Application, kMain));
  const statuses = [];
  for (let i = 1; i <= gt.mailPerDay; i++) {
    statuses.push(
      await ask(`2001:db8:1:${(i % 256).toString(16)}:${i}::1`, request),
    );
  }
  // Five emails, then the plain "could not be sent", and past 20 in the hour "too many".
  deepEqual(statuses, [
    ...Array(5).fill(200),
    ...Array(15).fill(503),
    ...Array(gt.mailPerDay - 20).fill(429),
  ]);
  equal(context.mailer.dump().length, 5);
  equal(await ask("2001:db8:1:100::1", request), 200);
  equal(await ask("192.0.2.1", request), 200);
});

test("an IPv4 address has the same share, however it is written, and it comes back the next day", async () => {
  const dataDir = context.get(DataDir);
  const now = Date.UTC(2026, 0, 1, 12);
  const take = (ip: string, time = now) =>
    gt.takeNetworkMail(dataDir, ip, { now: time });
  const taken = await Promise.all(
    Array.from({ length: 12 }, (_, i) =>
      take(i % 2 ? "192.0.2.7" : "::ffff:192.0.2.7"),
    ),
  );
  equal(taken.filter(Boolean).length, gt.networkMailPerDay);
  equal(await take("192.0.2.7"), false);
  equal(await take("192.0.2.8"), true);
  equal(await take("192.0.2.7", now + 24 * 60 * 60 * 1000), true);
});

test("one network's share is a small part of the day", () => {
  ok(gt.networkMailPerDay * 10 <= gt.mailPerDay);
});

test("what counts as one network", () => {
  for (const [address, network] of [
    ["192.0.2.7", "192.0.2.7"],
    ["::ffff:192.0.2.7", "192.0.2.7"],
    ["::ffff:c000:207", "192.0.2.7"],
    ["2001:db8:1:2:3:4:5:6", "2001:db8:1:0::/56"],
    ["2001:db8:1:ff::1", "2001:db8:1:0::/56"],
    ["2001:db8:1:100::1", "2001:db8:1:100::/56"],
    ["2001:db8:1:abcd::1", "2001:db8:1:ab00::/56"],
    ["2001:0DB8:0001:0002::1", "2001:db8:1:0::/56"],
    ["2001:db8::1", "2001:db8:0:0::/56"],
    ["fe80::1%en0", "fe80:0:0:0::/56"],
    ["::1", "0:0:0:0::/56"],
    ["not an address", "not an address"],
    ["", ""],
  ]) {
    equal(gt.networkOf(address), network, address);
  }
});

test("the share is counted under a hash that changes daily, and the row goes after its day", async () => {
  const dataDir = context.get(DataDir);
  const now = Date.UTC(2026, 0, 1, 12);
  const rows = () => Model.knex()("gutentype_counter");
  await gt.takeNetworkMail(dataDir, "192.0.2.7", { now });
  await gt.takeNetworkMail(dataDir, "192.0.2.7", { now: now + 86_400_000 });
  const names = (await rows()).map(({ name }) => name);
  equal(new Set(names).size, 2);
  ok(names.every((name) => name.length <= 32 && !name.includes("192.0.2")));

  await gt.takeDailyMail({ now }); // The site's own total stays.
  await gt.deleteOldSignIns({ now: now + 86_400_000 });
  deepEqual((await rows()).map(({ day }) => day).sort(), [
    "2026-01-01",
    "2026-01-02",
  ]);
  await gt.deleteOldSignIns({ now: now + 3 * 86_400_000 });
  deepEqual(
    (await rows()).map(({ name }) => name),
    [gt.mailCounter],
  );
});
