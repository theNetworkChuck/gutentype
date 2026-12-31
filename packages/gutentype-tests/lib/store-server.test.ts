import { deepEqual, equal, ok } from "node:assert/strict";
import { test } from "node:test";
import { Application } from "@fastr/core";
import { loadBook, Pack } from "@gutentype/content";
import {
  accountHeader,
  type CompactVerse,
  compactVerse,
  expandVerse,
  keysBatchSize,
  type KeysPage,
  keysPath,
  type KeysPutAnswer,
  makeTypist,
  type NotKeptReason,
  replay,
  score,
  scoreMinimum,
  scorePath,
  type ScoreResponse,
} from "@gutentype/engine";
import { dropEngineTables } from "@gutentype/server/lib/cli/schema.ts";
import { rankFor } from "@gutentype/server/lib/rank.ts";
import {
  createGutentypeSchema,
  engineTables,
  keystrokesTable,
  nameRemovedTable,
  nameTable,
  scoreTable,
} from "@gutentype/server/lib/schema.ts";
import { Level, Logger, type Message } from "@keybr/logger";
import { Model } from "objection";
import { findUser, kMain, startApp, TestContext } from "./server-harness.ts";

const context = new TestContext();
// John 1:2 differs between these translations. John 1:1 is identical.
const bsb = (await loadBook(Pack.BSB, "john")).chapters[0][1];
const kjv = (await loadBook(Pack.KJV, "john")).chapters[0][1];
const epoch = Date.UTC(2025, 0, 1);

function typing(i: number, wpm = 50, pack = "bsb", touch = false) {
  const typist = makeTypist({ seed: i + 1, wpm, missRate: 0.05, jitter: 0 });
  return compactVerse(
    typist.verse(
      { pack, book: "john", chapter: 1, verse: 2 },
      pack === "bsb" ? bsb : kjv,
      epoch + i * 60_000,
      touch,
    ),
  );
}

async function device(email = "user1@keybr.com") {
  const request = startApp(context.get(Application, kMain));
  const user = await findUser(email);
  await request.become(user.id!);
  const { id } = user.toDetails();
  const get = (path: string) =>
    request.GET(path).header(accountHeader, id).send();
  const put = (body: object) =>
    request.PUT(keysPath).header(accountHeader, id).send(body);
  const read = async <T>(path: string) => {
    const res = await get(path);
    equal(res.status, 200);
    equal(res.headers.get("Cache-Control"), "no-store");
    return res.body.json<T>();
  };
  return {
    userId: user.id!,
    get,
    put,
    /** `notKept`: the refusals to expect, as [finish, reason]. */
    send: async (
      rows: readonly CompactVerse[],
      pack = "bsb",
      notKept: readonly (readonly [number, NotKeptReason])[] = [],
    ) => {
      const res = await put({ pack, rows });
      equal(res.headers.get("Cache-Control"), "no-store");
      if (notKept.length === 0) {
        equal(await res.body.text(), "");
        equal(res.status, 204);
        return;
      }
      equal(res.status, 200);
      const answer = await res.body.json<KeysPutAnswer>();
      const order = (a: string, b: string) => a.localeCompare(b);
      deepEqual(
        answer.notKept
          .map(({ finishedAt, reason }) => `${finishedAt} ${reason}`)
          .sort(order),
        notKept.map((entry) => entry.join(" ")).sort(order),
      );
    },
    page: (pack = "bsb", after?: string) =>
      read<KeysPage>(
        keysPath +
          "?pack=" +
          pack +
          (after == null ? "" : "&after=" + encodeURIComponent(after)),
      ),
    score: () => read<ScoreResponse>(scorePath),
    deleteAccount: () =>
      request.DELETE("/_/account").header(accountHeader, id).send(),
  };
}

test("ISC-167: a second session reads every typing, per pack and account, once in finish order", async () => {
  const first = await device();
  const second = await device();
  const other = await device("user2@keybr.com");
  const rows = Array.from({ length: keysBatchSize + 2 }, (_, i) =>
    typing(i, 50, "bsb", i === 2),
  );
  const separate = typing(rows.length, 45, "kjv");
  await first.send(rows.slice(2).reverse());
  await first.send([rows[0], rows[1], rows[2]]);
  await first.send([separate], "kjv");
  const page = await second.page();
  equal(page.rows.length, keysBatchSize);
  deepEqual(page.rows, rows.slice(0, keysBatchSize));
  ok(page.next);
  const last = await second.page("bsb", page.next);
  deepEqual(last, { rows: rows.slice(keysBatchSize), next: null });
  deepEqual(expandVerse(page.rows[2]), expandVerse(rows[2]));
  deepEqual(await second.page("kjv"), { rows: [separate], next: null });
  deepEqual(await other.page(), { rows: [], next: null });
  equal((await other.score()).keyboardVerses, 0);
  await other.send([rows[0]]);
  deepEqual((await other.page()).rows, [rows[0]]);
});

test("ISC-167: malformed batches fail atomically and a bad cursor is refused", async () => {
  const me = await device();
  const row = typing(0);
  for (const body of [
    {},
    { pack: "bsb", rows: {} },
    { pack: "unknown", rows: [row] },
    { pack: "bsb", rows: [row, null] },
    { pack: "bsb", rows: [row, { ...row, keys: [bsb, [0], []] }] },
    { pack: "bsb", rows: [row, { ...row, touch: 1 }] },
  ]) {
    const response = await me.put(body);
    equal(response.status, 400);
    equal(response.headers.get("Cache-Control"), "no-store");
  }
  const oversized = await me.put({
    pack: "bsb",
    rows: Array(keysBatchSize + 1).fill(row),
  });
  equal(oversized.status, 413);
  equal(oversized.headers.get("Cache-Control"), "no-store");
  for (const cursor of ["", "-1", "1.5", "1x", "9007199254740992"]) {
    equal((await me.get(keysPath + "?pack=bsb&after=" + cursor)).status, 400);
  }
  deepEqual((await me.page()).rows, []);
  deepEqual(await Model.knex()(scoreTable), []);
});

test("ISC-172: skip wrong text, omitted or unknown verses, wrong translations and implausible pace individually", async () => {
  ok(bsb !== kjv);
  const me = await device();
  const first = typing(0);
  const last = typing(10);
  const row = typing(1);
  const boundary = typing(8);
  const intervals = boundary.keys[1].map((_, i) => (i ? 48 : 0));
  // Exactly 250 words per minute, then a millisecond too fast.
  intervals[1] += 48;
  const atLimit = { ...boundary, keys: [bsb, intervals, []] as const };
  const over = [...intervals];
  over[1]--;
  const batch = [
    first,
    { ...row, keys: ["X" + bsb.slice(1), row.keys[1], row.keys[2]] },
    { ...row, keys: ["Wrong verse", row.keys[1], row.keys[2]] },
    { ...typing(2), chapter: 5, verse: 4 },
    { ...typing(3), book: "unknown" },
    { ...typing(4), verse: 999 },
    typing(5, 50, "kjv"),
    { ...typing(5, 50, "kjv"), pack: "bsb" },
    typing(6, 1000),
    { ...typing(7), keys: [bsb, over, []] },
    atLimit,
    { ...typing(9), keys: [bsb, intervals.map(() => 0), []] },
    last,
  ] as const;
  const pace = [8, 9, 11];
  await me.send(
    batch,
    "bsb",
    batch.flatMap(({ finishedAt }, i) =>
      [0, 10, 12].includes(i)
        ? []
        : [[finishedAt, pace.includes(i) ? "pace" : "text"] as const],
    ),
  );
  deepEqual((await me.page()).rows, [first, atLimit, last]);
  deepEqual((await me.page("kjv")).rows, []);
  equal((await me.score()).keyboardVerses, 3);
});

test("ISC-167, ISC-172: a future finish cannot advance the cursor or change the score", async (t) => {
  const now = Date.UTC(2027, 0, 1);
  t.mock.method(Date, "now", () => now);
  const me = await device();
  const rows = Array.from({ length: keysBatchSize }, (_, i) => typing(i));
  await me.send(rows.slice(0, -2));
  const future = { ...typing(100, 200), finishedAt: Date.UTC(2037, 0, 1) };
  await me.send([rows.at(-2)!, future, rows.at(-1)!], "bsb", [
    [future.finishedAt, "clock"],
  ]);

  // Exactly one page of real finishes. A stray row would produce a cursor.
  const page = await me.page();
  equal(page.next, null);
  deepEqual(page.rows, rows);
  const actual = await me.score();
  const valid = rows.map(expandVerse);
  equal(actual.keyboardVerses, valid.length);
  equal(actual.score, score(valid).score);
  equal(
    actual.best,
    // The server keeps a best only from the verse that gives a rank.
    Math.max(
      ...valid
        .slice(scoreMinimum - 1)
        .map((_, i) => score(valid.slice(0, i + scoreMinimum)).score!),
    ),
  );

  const limit = now + 10 * 60_000;
  await me.send([{ ...future, finishedAt: limit + 1 }], "bsb", [
    [limit + 1, "clock"],
  ]);
  deepEqual(await me.score(), actual);
  const allowed = { ...future, finishedAt: limit };
  await me.send([allowed]);
  const cursor = (await me.page()).next;
  equal(cursor, String(rows.at(-1)!.finishedAt));
  deepEqual(await me.page("bsb", cursor!), { rows: [allowed], next: null });
});

test("ISC-172: overlap covers either end, containment, touch, other packs and the same batch, but not adjacency", async () => {
  const me = await device();
  const middle = typing(2);
  const duration = replay(expandVerse(middle)).time;
  const at = (offset: number) => ({
    ...middle,
    finishedAt: middle.finishedAt + offset,
  });
  await me.send([middle]);
  const clashing = [
    at(1 - duration),
    at(duration - 1),
    { ...typing(3, 20), finishedAt: middle.finishedAt + 1 },
  ];
  await me.send(
    clashing,
    "bsb",
    clashing.map(({ finishedAt }) => [finishedAt, "overlap"]),
  );
  await me.send(
    [{ ...typing(3, 150, "kjv", true), finishedAt: middle.finishedAt - 1 }],
    "kjv",
    [[middle.finishedAt - 1, "overlap"]],
  );
  await me.send([at(duration), at(duration + 1), at(-duration)], "bsb", [
    [middle.finishedAt + duration + 1, "overlap"],
  ]);
  deepEqual((await me.page()).rows, [at(-duration), middle, at(duration)]);
  deepEqual((await me.page("kjv")).rows, []);
});

test("ISC-172: of two different verses finished in the same millisecond, the second is named as not kept", async () => {
  const me = await device();
  const { finishedAt } = typing(1);
  const second = { ...typing(2), finishedAt };
  await me.send([typing(1)]);
  await me.send([second], "bsb", [[finishedAt, "overlap"]]);
  const other = { ...typing(4), finishedAt: typing(3).finishedAt };
  await me.send([typing(3), other], "bsb", [[other.finishedAt, "overlap"]]);
  deepEqual((await me.page()).rows, [typing(1), typing(3)]);
  equal((await me.score()).keyboardVerses, 2);
});

test("ISC-172: the same keys with another touch flag are not a retry, stored or in one batch", async () => {
  const me = await device();
  for (const [i, touch] of [true, false].entries()) {
    const row = { ...typing(i), touch };
    const flipped = { ...row, touch: !touch };
    await me.send([row]);
    await me.send([row, row]);
    await me.send([flipped], "bsb", [[row.finishedAt, "overlap"]]);
    const next = { ...typing(i + 5), touch };
    await me.send([next, { ...next, touch: !touch }], "bsb", [
      [next.finishedAt, "overlap"],
    ]);
  }
  equal((await me.score()).keyboardVerses, 2);
});

test("ISC-172: concurrent sessions cannot double-count the same time", async () => {
  const a = await device();
  const b = await device();
  const row = typing(0);
  const answers = await Promise.all([
    a.put({ pack: "bsb", rows: [row, typing(1)] }),
    b.put({
      pack: "bsb",
      rows: [{ ...row, finishedAt: row.finishedAt + 1 }, typing(2)],
    }),
  ]);
  // Whichever came second is told.
  deepEqual(answers.map(({ status }) => status).sort(), [200, 204]);
  equal((await b.page()).rows.length, 3);
  equal((await a.score()).keyboardVerses, 3);
});

test("ISC-172: the server replays the keys and ignores posted scores and identity", async () => {
  const me = await device();
  const db = Model.knex();
  const rows = Array.from({ length: 25 }, (_, i) => typing(i));
  await me.send([typing(30, 60, "bsb", true)]);
  deepEqual(
    (await me.page()).rows.map((row) => row.touch),
    [true],
  );
  equal((await me.score()).keyboardVerses, 0);
  await me.send(rows.slice(0, 24));
  const early = await me.score();
  equal(early.score, null);
  equal(early.best, null);
  equal(early.keyboardVerses, 24);
  const bogus = {
    score: 9999,
    best: 9999,
    speed: 9999,
    accuracy: 1,
    user_id: 123456,
    place: 1,
    name: "Not Listed",
  };
  equal(
    (await me.put({ ...bogus, pack: "bsb", rows: [{ ...rows[24], ...bogus }] }))
      .status,
    204,
  );
  const record = await db(keystrokesTable)
    .where({ finished_at: rows[24].finishedAt })
    .first();
  const stats = replay(expandVerse(rows[24]));
  equal(record.user_id, me.userId);
  equal(record.speed, stats.speed);
  equal(record.accuracy, stats.accuracy);
  const expected = score((await me.page()).rows.map(expandVerse));
  const before = await me.score();
  deepEqual(before, {
    score: expected.score,
    best: expected.score,
    keyboardVerses: 25,
    name: null,
    ...(await rankFor(me.userId)),
  });
  equal(
    (
      await me.put({
        ...bogus,
        pack: "bsb",
        rows: rows.map((row) => ({ ...row, ...bogus })),
      })
    ).status,
    204,
  );
  equal((await me.put(bogus)).status, 400);
  deepEqual(await me.score(), before);
});

test("ISC-172: late history replaces a false best, and the real peak can occur inside a batch", async () => {
  const me = await device();
  const db = Model.knex();
  const slow = Array.from({ length: 25 }, (_, i) => typing(i, 25, "kjv"));
  const fast = Array.from({ length: 25 }, (_, i) => typing(25 + i, 95));
  await me.send(fast);
  const before = await me.score();
  ok(before.best);
  await me.send(slow, "kjv");
  const after = await me.score();
  ok(after.best && after.best < before.best);
  const tail = Array.from({ length: 100 }, (_, i) =>
    typing(50 + i, i < 50 ? 110 : 30),
  );
  await db(nameTable).insert({
    user_id: me.userId,
    name: "River",
    name_lower: "river",
  });
  await db(scoreTable).where({ user_id: me.userId }).update({ dropped: true });
  await me.send(tail.toReversed());
  const all = [...slow, ...fast, ...tail].map(expandVerse);
  const best = Math.max(
    ...all.map((_, i) => score(all.slice(0, i + 1)).score ?? 0),
  );
  const current = score(all);
  ok(best > current.score!);
  deepEqual(await me.score(), {
    score: current.score,
    best,
    keyboardVerses: all.length,
    name: "River",
    ...(await rankFor(me.userId)),
  });
  equal(
    (await db(scoreTable).where({ user_id: me.userId }).first()).dropped,
    1,
  );
});

test("ISC-172: after a full window, appends and backfills match chronological replay at every sync", async () => {
  const me = await device();
  const records = Array.from({ length: 247 }, (_, i) =>
    typing(i, 35 + (i % 57), "bsb", i % 9 === 0),
  );
  const sent: CompactVerse[] = [];
  for (const batch of [
    records.slice(0, 100),
    records.slice(100, 150),
    records.slice(210),
    records.slice(150, 210),
  ]) {
    await me.send(batch);
    sent.push(...batch);
    const all = sent
      .toSorted((a, b) => a.finishedAt - b.finishedAt)
      .map(expandVerse);
    const actual = await me.score();
    const current = score(all);
    equal(actual.score, current.score);
    equal(actual.keyboardVerses, current.keyboardVerses);
    equal(
      actual.best,
      Math.max(...all.map((_, i) => score(all.slice(0, i + 1)).score ?? 0)),
    );
  }
});

test("ISC-168: deletion clears the record, rank inputs, exclusion and name for just that account", async () => {
  const me = await device();
  const second = await device();
  const other = await device("user2@keybr.com");
  const db = Model.knex();
  for (const person of [me, other]) {
    await person.send(Array.from({ length: 25 }, (_, i) => typing(i)));
    const name = person === me ? "Birch" : "Pine";
    await db(nameTable).insert({
      user_id: person.userId,
      name,
      name_lower: name.toLowerCase(),
    });
  }
  await db(scoreTable).where({ user_id: me.userId }).update({ dropped: true });
  const before = await other.score();
  equal((await me.deleteAccount()).status, 204);
  for (const table of [keystrokesTable, scoreTable, nameTable]) {
    deepEqual(await db(table).where({ user_id: me.userId }), []);
    ok(await db(table).where({ user_id: other.userId }).first());
  }
  equal((await second.put({ pack: "bsb", rows: [typing(40)] })).status, 403);
  deepEqual(await other.score(), before);
  equal((await other.page()).rows.length, 25);
});

test("ISC-168: a deletion during the upload leaves no typing or score", async () => {
  const me = await device();
  const db = Model.knex();
  await db.raw(
    "CREATE TRIGGER gone AFTER INSERT ON gutentype_keystrokes BEGIN DELETE FROM user WHERE id = NEW.user_id; END",
  );
  try {
    equal((await me.put({ pack: "bsb", rows: [typing(0)] })).status, 403);
  } finally {
    await db.raw("DROP TRIGGER gone");
  }
  deepEqual(await db(keystrokesTable), []);
  deepEqual(await db(scoreTable), []);
});

test("ISC-168: rolling back populated tables and upgrading again cannot bring the record back", async () => {
  const me = await device();
  const db = Model.knex();
  await me.send(Array.from({ length: 25 }, (_, i) => typing(i)));
  await db(scoreTable).where({ user_id: me.userId }).update({ dropped: true });
  await db(nameTable).insert({
    user_id: me.userId,
    name: "Reed",
    name_lower: "reed",
  });
  await db(nameRemovedTable).insert({ name: "Old Name", removed_at: epoch });
  for (const table of engineTables) ok(await db(table).first(), table);
  try {
    await dropEngineTables(db);
    for (const table of engineTables)
      equal(await db.schema.hasTable(table), false, table);
    ok(await db("user").where({ id: me.userId }).first());
  } finally {
    await createGutentypeSchema(db);
  }
  for (const table of engineTables) deepEqual(await db(table), [], table);
  deepEqual((await me.page()).rows, []);
  const result = await me.score();
  equal(result.best, null);
  equal(result.name, null);
  equal(result.place, null);
});

test("ISC-167: failure to store a score rolls back the batch and keeps typing out of logs", async () => {
  const me = await device();
  const db = Model.knex();
  const messages: Message[] = [];
  Logger.configure({
    level: Level.DEBUG,
    transports: [{ append: (msg) => messages.push(msg) }],
  });
  await db.raw(
    "CREATE TRIGGER fail_score BEFORE INSERT ON gutentype_score BEGIN SELECT RAISE(ABORT, 'score unavailable'); END",
  );
  try {
    const response = await me.put({ pack: "bsb", rows: [typing(0)] });
    equal(response.status, 503);
    equal(response.headers.get("Cache-Control"), "no-store");
    equal((await response.body.text()).includes(bsb), false);
  } finally {
    await db.raw("DROP TRIGGER fail_score");
  }
  deepEqual(await db(keystrokesTable), []);
  deepEqual(await db(scoreTable), []);
  const log = JSON.stringify(messages);
  for (const text of [
    bsb,
    String(epoch),
    "score unavailable",
    "user1@keybr.com",
  ])
    equal(log.includes(text), false);
});
