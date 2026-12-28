/*
 * ISC-58, ISC-132, ISC-139: every network gets 10 requests per day and every address gets 5.
 * Of the site's 90 daily sends, at most 60 go to addresses with no account.
 */
import { deepEqual, equal, ok } from "node:assert/strict";
import { test } from "node:test";
import { Application } from "@fastr/core";
import * as gt from "@gutentype/server";
import { DataDir } from "@keybr/config";
import { User } from "@keybr/database";
import { Model } from "objection";
import { adultSignIn, kMain, startApp, TestContext } from "./server-harness.ts";

const context = new TestContext();
let n = 0;

async function ask(
  ip: string,
  request: ReturnType<typeof startApp>,
  email = `person${n++}@example.com`,
) {
  const response = await request
    .POST("/auth/login/register-email")
    .header("CF-Connecting-IP", ip)
    .send(adultSignIn(email));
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
  // Ten emails, then the network limit, then the hourly limit.
  deepEqual(statuses, [
    ...Array(10).fill(200),
    ...Array(10).fill(503),
    ...Array(gt.mailPerDay - 20).fill(429),
  ]);
  equal(context.mailer.dump().length, 10);
  equal(await ask("2001:db8:1:100::1", request), 200);
  equal(await ask("192.0.2.1", request), 200);
});

test("an IPv4 address has the same share, however it is written, and it comes back the next day", async () => {
  const dataDir = context.get(DataDir);
  const now = Date.UTC(2026, 0, 1, 12);
  const take = (ip: string, time = now) =>
    gt.takeNetworkMail(dataDir, ip, { now: time });
  const taken = await Promise.all(
    Array.from({ length: 24 }, (_, i) =>
      take(i % 2 ? "192.0.2.7" : "::ffff:192.0.2.7"),
    ),
  );
  equal(taken.filter(Boolean).length, gt.networkMailPerDay);
  equal(await take("192.0.2.7"), false);
  equal(await take("192.0.2.8"), true);
  equal(await take("192.0.2.7", now + 24 * 60 * 60 * 1000), true);
});

test("one network's share is a small part of the day", () => {
  ok(gt.networkMailPerDay * 6 <= gt.newAddressMailPerDay);
  ok(gt.newAddressMailPerDay * 1.5 <= gt.mailPerDay);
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

test("made-up addresses from many networks use up only their 60; someone with an account still gets an email", async () => {
  await User.login("member@example.com");
  context.mailer.dump();
  const request = startApp(context.get(Application, kMain));
  const statuses = [];
  for (let i = 0; i < 70; i++) {
    statuses.push(await ask(`198.51.100.${i % 18}`, request));
  }
  deepEqual(statuses, [...Array(60).fill(200), ...Array(10).fill(503)]);
  equal(context.mailer.dump().length, 60);

  // From a network of its own, and from one whose share is gone.
  equal(await ask("192.0.2.1", request, "Member@Example.com"), 200);
  equal(await ask("192.0.2.1", request), 503);
  deepEqual(
    context.mailer.dump().map(({ to }) => to),
    ["member@example.com"],
  );
});

test("requests for existing and new addresses share one network limit", async () => {
  context.mailer.dump();
  await User.login("parent@example.com");
  await User.login("member@example.com");
  const request = startApp(context.get(Application, kMain));
  const home = "192.0.2.1";
  for (let i = 0; i < 3; i++) {
    equal(await ask(home, request, "parent@example.com"), 200);
  }
  for (let i = 0; i < 7; i++) equal(await ask(home, request), 200);
  equal(await ask(home, request), 503);
  equal(await ask(home, request, "member@example.com"), 503);
  equal(context.mailer.dump().length, 10);
  equal(await ask("192.0.2.2", request, "member@example.com"), 200);
});

test("deleting one account keeps the shared network counts and the other address's counts", async () => {
  const dataDir = context.get(DataDir);
  const home = "192.0.2.1";
  const user = await User.login("leaving@example.com");
  await User.login("staying@example.com");
  for (const day of [1, 2]) {
    const now = Date.UTC(2026, 0, day, 12);
    for (const email of ["leaving@example.com", "staying@example.com"]) {
      equal(await gt.takeMail(dataDir, email, home, { now }), null);
    }
  }
  const counts = async () =>
    (
      await Model.knex()(gt.counterTable)
        .where("name", "like", `${gt.hashedCount}%`)
        .pluck("count")
    )
      .map(Number)
      .sort();
  deepEqual(await counts(), [1, 1, 1, 1, 2, 2]);
  await gt.purgeUser(dataDir, user);
  deepEqual(await counts(), [1, 1, 2, 2]);
});

test("an address with an account gets 5 a day, from any network, and its count is a hash", async () => {
  const dataDir = context.get(DataDir);
  const now = Date.UTC(2026, 0, 1, 12);
  await User.login("member@example.com");
  const take = (ip: string, time = now) =>
    gt.takeMail(dataDir, "member@example.com", ip, { now: time });
  const taken = await Promise.all(
    Array.from({ length: 12 }, (_, i) => take(`192.0.2.${i}`)),
  );
  equal(taken.filter((refusal) => refusal == null).length, 5);
  equal(await take("192.0.2.99"), "address");
  equal(await take("192.0.2.99", now + 24 * 60 * 60 * 1000), null);
  const names = (await Model.knex()("gutentype_counter")).map(
    ({ name }) => name,
  );
  ok(names.every((name) => name.length <= 32 && !name.includes("member")));
});

test("the whole day's 90 hold for people with an account too", async () => {
  const dataDir = context.get(DataDir);
  const now = Date.UTC(2026, 0, 1, 12);
  await Model.knex()("gutentype_counter").insert({
    name: gt.mailCounter,
    day: "2026-01-01",
    count: gt.mailPerDay,
  });
  await User.login("member@example.com");
  for (const email of ["member@example.com", "new@example.com"]) {
    equal(await gt.takeMail(dataDir, email, "192.0.2.1", { now }), "site");
  }
});
