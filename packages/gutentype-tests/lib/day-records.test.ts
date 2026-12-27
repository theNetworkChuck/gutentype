/*
 * ISC-112 and ISC-133, server side: `GET /_/gutentype/days` and `PUT /_/gutentype/days` with `{days}`. Records merge
 * by the daily module's rule, and a submission with one record outside the bounds is refused whole.
 */
import { deepEqual, equal, rejects } from "node:assert/strict";
import { mock, test } from "node:test";
import { Application } from "@fastr/core";
import {
  type DayRecord,
  firstDailyDate,
  localDate,
  maxDayRecords,
} from "@gutentype/challenge/lib/daily/index.ts";
import { latestDay } from "@gutentype/challenge/lib/days/bounds.ts";
import { createGutentypeSchema, saveDays } from "@gutentype/server";
import { Level, Logger, type Message } from "@keybr/logger";
import { Model } from "objection";
import { findUser, kMain, startApp, TestContext } from "./server-harness.ts";

// No day before the launch is accepted: late enough for the longest history a request may carry.
mock.timers.enable({ apis: ["Date"], now: Date.parse("2037-03-01T12:00:00Z") });

const context = new TestContext();
const path = "/_/gutentype/days";
const dayMs = 86_400_000;

/** The UTC date some days from now. */
const utcDate = (days: number) =>
  localDate(new Date(Date.now() + days * dayMs), "UTC");

const day = (over: Partial<DayRecord> = {}): DayRecord => ({
  date: "2027-01-20",
  minutes: 12.5,
  goal: 30,
  met: false,
  ...over,
});

async function signedIn(email = "user1@keybr.com") {
  const request = startApp(context.get(Application, kMain));
  await request.become((await findUser(email)).id!);
  return request;
}

const stored = () => Model.knex()("gutentype_day").select();

test("without a session both answer 403 and nothing is stored", async () => {
  const request = startApp(context.get(Application, kMain));
  equal((await request.GET(path).send()).status, 403);
  equal((await request.PUT(path).send({ days: [day()] })).status, 403);
  deepEqual(await stored(), []);
});

test("a day record reads back as it was sent, only for its own person", async () => {
  const me = await signedIn();
  const them = await signedIn("user2@keybr.com");
  const days = [
    day({ date: "2027-01-19", minutes: 1 / 3 }),
    day({ minutes: 30, met: true }),
  ];

  equal((await me.PUT(path).send({ days })).status, 204);

  const response = await me.GET(path).send();
  equal(response.status, 200);
  equal(response.headers.get("Cache-Control"), "private, no-cache");
  deepEqual(await response.body.json(), { days });
  deepEqual(await (await them.GET(path).send()).body.json(), { days: [] });
});

test("the larger minutes win and a met day stays met, whichever comes first", async () => {
  const long = day({ minutes: 40, goal: 60, met: false });
  const met = day({ minutes: 20, goal: 20, met: true });
  for (const [first, second] of [
    [long, met],
    [met, long],
  ]) {
    await Model.knex()("gutentype_day").delete();
    const me = await signedIn();
    await me.PUT(path).send({ days: [first] });
    await me.PUT(path).send({ days: [second] });
    deepEqual(await (await me.GET(path).send()).body.json(), {
      days: [day({ minutes: 40, goal: 20, met: true })],
    });
    equal((await stored()).length, 1, "one row per person and date");
  }
});

test("the bounds themselves are accepted", async () => {
  const me = await signedIn();
  const days = [
    day({ date: firstDailyDate, minutes: 0, goal: 1 }),
    day({ date: "2027-01-02", minutes: 1440, goal: 120, met: true }),
  ];
  equal((await me.PUT(path).send({ days })).status, 204);
  equal((await stored()).length, 2);
});

test("a record outside the bounds is refused with everything sent beside it", async () => {
  const me = await signedIn();
  const good = day({ date: firstDailyDate });
  const bad: Record<string, unknown> = {
    "a second row for one date": { ...good, minutes: 5 },
    "1441 minutes": day({ minutes: 1441 }),
    "less than no minutes": day({ minutes: -1 }),
    "minutes in words": { ...day(), minutes: "12" },
    "a goal of 0": day({ goal: 0 }),
    "a goal of 121": day({ goal: 121 }),
    "half a minute of goal": day({ goal: 1.5 }),
    "a date that is not one": day({ date: "2027-02-30" }),
    "the day before the launch": day({ date: "2026-12-26" }),
    "a date with a time": day({ date: "2027-01-20T00:00:00Z" }),
    "met in words": { ...day(), met: "yes" },
    "a field too many": { ...day(), note: "x" },
    "a field too few": { date: "2027-01-20", minutes: 1, goal: 30 },
    "nothing": null,
  };
  for (const [what, record] of Object.entries(bad)) {
    const response = await me.PUT(path).send({ days: [good, record] });
    equal(response.status, 400, what);
    deepEqual(await stored(), [], what);
  }
});

test("a body that is not a list of days, or is too long, is refused", async () => {
  const me = await signedIn();
  const start = Date.parse(firstDailyDate);
  const many = Array.from({ length: maxDayRecords + 1 }, (_, i) =>
    day({ date: localDate(new Date(start + i * dayMs), "UTC") }),
  );
  for (const body of [{}, [], { days: null }, { days: {} }, { days: many }]) {
    equal((await me.PUT(path).send(body)).status, 400);
  }
  deepEqual(await stored(), []);
  equal(
    (await me.PUT(path).send({ days: many.slice(0, maxDayRecords) })).status,
    204,
  );
});

test("tomorrow in UTC is the last date that is not the future", async () => {
  // Somewhere it is already tomorrow (UTC+14), and nowhere is it the day after.
  const now = new Date("2026-12-27T23:59:59.999Z");
  equal(latestDay(now), "2026-12-28");
  equal(latestDay(new Date("2026-12-28T00:00:00Z")), "2026-12-29");
  equal(localDate(now, "Pacific/Kiritimati"), "2026-12-28");

  const me = await signedIn();
  const put = async (days: number) =>
    (await me.PUT(path).send({ days: [day({ date: utcDate(days) })] })).status;
  equal(await put(2), 400);
  deepEqual(await stored(), []);
  equal(await put(1), 204);
  equal(await put(0), 204);
});

test("two devices sending at once both count", async () => {
  const me = await signedIn();
  const other = await signedIn();
  const statuses = await Promise.all(
    [5, 25, 15, 10].map(
      async (minutes, i) =>
        (
          await (i % 2 === 1 ? me : other)
            .PUT(path)
            .send({ days: [day({ minutes, met: minutes === 5 })] })
        ).status,
    ),
  );
  deepEqual(statuses, [204, 204, 204, 204]);
  deepEqual(await (await me.GET(path).send()).body.json(), {
    days: [day({ minutes: 25, met: true })],
  });
});

test("no day, account id or email reaches the log, even when the database fails", async () => {
  const messages: Message[] = [];
  Logger.configure({
    level: Level.DEBUG,
    transports: [{ append: (message) => messages.push(message) }],
  });
  const me = await signedIn();
  const days = [day({ minutes: 12.75 })];
  equal((await me.PUT(path).send({ days })).status, 204);
  equal((await me.PUT(path).send({ days: [...days, ...days] })).status, 400);
  equal(
    (
      await me
        .PUT(path)
        .header("Content-Type", "application/json")
        .send(JSON.stringify({ days }).slice(0, -2))
    ).status,
    400,
  );

  const knex = Model.knex();
  await knex.schema.dropTable("gutentype_day");
  try {
    equal((await me.PUT(path).send({ days })).status, 503);
    equal((await me.GET(path).send()).status, 503);
  } finally {
    await createGutentypeSchema(knex);
  }
  const log = messages
    .map((m) =>
      JSON.stringify([m.format, m.args, m.err?.message, m.err?.stack]),
    )
    .join("\n");
  equal(
    /Day records not %s.*saved/.test(log),
    true,
    "the failure is not logged",
  );
  for (const secret of ["2027-01-20", "12.75", "user_id", "user1@keybr.com"]) {
    equal(log.includes(secret), false, `the log carries ${secret}`);
  }
});

test("a request that outlives its account stores nothing", async () => {
  await rejects(saveDays(999_999, [day()]), { status: 403 });
  deepEqual(await stored(), []);
});
