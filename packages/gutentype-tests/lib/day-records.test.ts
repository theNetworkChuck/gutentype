/*
 * ISC-112 and ISC-133, server side: `GET /_/gutentype/days` and `PUT /_/gutentype/days` with `{days}`. Records merge
 * by the daily module's rule, and a submission with one record outside the bounds is refused whole.
 */
import { deepEqual, equal, match, rejects } from "node:assert/strict";
import { mock, test } from "node:test";
import { Application } from "@fastr/core";
import {
  type DayRecord,
  firstDailyDate,
  localDate,
  maxDayRecords,
} from "@gutentype/challenge/lib/daily/index.ts";
import { latestDay } from "@gutentype/challenge/lib/days/bounds.ts";
import { accountHeader } from "@gutentype/content";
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

/** A page of the person: every request names the account, as the page's own do. */
async function signedIn(email = "user1@keybr.com") {
  const request = startApp(context.get(Application, kMain));
  const user = await findUser(email);
  await request.become(user.id!);
  const { id } = user.toDetails();
  return {
    id,
    become: request.become,
    GET: (path: string) => request.GET(path).header(accountHeader, id),
    PUT: (path: string) => request.PUT(path).header(accountHeader, id),
    unnamed: request,
  };
}

const list = async (request: Awaited<ReturnType<typeof signedIn>>) =>
  (await request.GET(path).send()).body.json<{ days: DayRecord[] }>();

const stored = () => Model.knex()("gutentype_day").select();

test("without a session both answer 403 and nothing is stored", async () => {
  const request = startApp(context.get(Application, kMain));
  equal((await request.GET(path).send()).status, 403);
  equal((await request.PUT(path).send({ days: [day()] })).status, 403);
  deepEqual(await stored(), []);
});

test("a page of one account, with another signed in since, is refused: it reads nothing and stores nothing", async () => {
  const page = await signedIn("user1@keybr.com");
  equal((await page.PUT(path).send({ days: [day()] })).status, 200);
  const before = await stored();
  await page.become((await findUser("user2@keybr.com")).id!); // In another tab: one cookie for both.

  const get = await page.GET(path).send();
  equal(get.status, 409);
  equal("days" in (await get.body.json<any>()), false);
  const put = await page.PUT(path).send({ days: [day({ minutes: 25 })] });
  equal(put.status, 409);
  deepEqual(await stored(), before);
});

test("a request that names no account is refused", async () => {
  const { unnamed } = await signedIn();
  equal((await unnamed.GET(path).send()).status, 409);
  equal((await unnamed.PUT(path).send({ days: [day()] })).status, 409);
  deepEqual(await stored(), []);
});

test("no answer about day records is ever stored by a cache", async () => {
  const me = await signedIn();
  const anon = startApp(context.get(Application, kMain));
  const text = (body: string) =>
    me.PUT(path).header("Content-Type", "application/json").send(body);
  const answers = {
    200: () => me.GET(path).send(),
    2000: () => me.PUT(path).send({ days: [day()] }),
    400: () => me.PUT(path).send({ days: [null] }),
    4000: () => text("{"),
    403: () => anon.GET(path).send(),
    4030: () => anon.PUT(path).send({ days: [day()] }),
    409: () => me.unnamed.GET(path).send(),
    4090: () => me.unnamed.PUT(path).send({ days: [day()] }),
    413: () => text(" ".repeat(512 * 1024 + 1)),
    415: () => me.PUT(path).header("Content-Type", "text/plain").send("x"),
  };
  for (const [what, ask] of Object.entries(answers)) {
    const response = await ask();
    equal(response.status, Number(what.slice(0, 3)), what);
    match(String(response.headers.get("Cache-Control")), /\bno-store\b/, what);
  }
});

test("a body of 512 KiB is read; one byte more is refused before it is parsed", async () => {
  const me = await signedIn();
  const send = async (body: string) =>
    (await me.PUT(path).header("Content-Type", "application/json").send(body))
      .status;
  const limit = 512 * 1024;
  const good = JSON.stringify({ days: [day()] });
  equal(await send(good.padEnd(limit + 1)), 413);
  equal(await send("{".padEnd(limit + 1)), 413, "parsed before it was refused");
  deepEqual(await stored(), []);
  equal(await send("{".padEnd(limit)), 400);
  equal(await send(good.padEnd(limit)), 200);
  equal((await stored()).length, 1);
});

test("a PUT answers with what the account now holds for the days it sent", async () => {
  const me = await signedIn();
  const early = day({ date: "2027-01-19", minutes: 40, met: true });
  await me.PUT(path).send({ days: [early, day({ minutes: 24 })] });
  const response = await me.PUT(path).send({ days: [day({ minutes: 10 })] });
  deepEqual(await response.body.json(), { days: [day({ minutes: 24 })] });
});

test("a day record reads back as it was sent, only for its own person", async () => {
  const me = await signedIn();
  const them = await signedIn("user2@keybr.com");
  const days = [
    day({ date: "2027-01-19", minutes: 1 / 3 }),
    day({ minutes: 30, met: true }),
  ];

  equal((await me.PUT(path).send({ days })).status, 200);

  deepEqual(await list(me), { days });
  deepEqual(await list(them), { days: [] });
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
    deepEqual(await list(me), {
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
  equal((await me.PUT(path).send({ days })).status, 200);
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
    "the day before the launch": day({ date: "2026-12-27" }),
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
    200,
  );
});

test("today where the date changes first (UTC+14) is the last date that is not the future", async () => {
  for (const [now, latest] of [
    ["2027-01-15T00:01:00Z", "2027-01-15"],
    ["2027-01-15T09:59:59.999Z", "2027-01-15"],
    ["2027-01-15T10:00:00Z", "2027-01-16"],
    ["2027-01-15T23:59:59.999Z", "2027-01-16"],
    ["2027-01-16T00:00:00Z", "2027-01-16"],
  ]) {
    equal(latestDay(new Date(now)), latest, now);
    equal(localDate(new Date(now), "Pacific/Kiritimati"), latest, now);
  }

  const me = await signedIn();
  const put = async (days: number) =>
    (await me.PUT(path).send({ days: [day({ date: utcDate(days) })] })).status;
  mock.timers.setTime(Date.parse("2037-03-01T09:59:00Z"));
  try {
    equal(await put(1), 400, "it is tomorrow nowhere yet");
    deepEqual(await stored(), []);
    equal(await put(0), 200);
    mock.timers.setTime(Date.parse("2037-03-01T10:00:00Z"));
    equal(await put(2), 400);
    equal(await put(1), 200);
  } finally {
    mock.timers.setTime(Date.parse("2037-03-01T12:00:00Z"));
  }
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
  deepEqual(statuses, [200, 200, 200, 200]);
  deepEqual(await list(me), {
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
  equal((await me.PUT(path).send({ days })).status, 200);
  equal((await me.PUT(path).send({ days: [...days, ...days] })).status, 400);
  equal((await me.unnamed.PUT(path).send({ days })).status, 409);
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

test("a request that outlives its account stores nothing and is answered 403", async () => {
  await rejects(saveDays(999_999, [day()]), { status: 403 });
  deepEqual(await stored(), []);

  // Deleted between the look at the session and the write.
  const me = await signedIn();
  await Model.knex().raw(
    "CREATE TRIGGER gone AFTER INSERT ON gutentype_day BEGIN DELETE FROM user WHERE id = NEW.user_id; END",
  );
  try {
    equal((await me.PUT(path).send({ days: [day()] })).status, 403);
  } finally {
    await Model.knex().raw("DROP TRIGGER gone");
  }
  deepEqual(await stored(), []);
});
