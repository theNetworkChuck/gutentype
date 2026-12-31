/*
 * ISC-196: a stop, more than 5 seconds before a key, counts as 5 seconds: in the verse's row, in the replay of its
 * record, in the browser's score and in the server's. Whether two verses overlap is judged on the times as typed,
 * and the timings are stored as typed. One command works the server's stored numbers out again.
 */
import { deepEqual, equal, match, ok, throws } from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { loadBook, Pack } from "@gutentype/content";
import {
  compactVerse,
  fastestSpeed,
  historyOf,
  maxVerseWpm,
  plausiblePace,
  replay,
  replayAsTyped,
  score,
  timeAsTyped,
  type TypedVerse,
  verseNumbers,
} from "@gutentype/engine";
import { loadKeys, saveKeys } from "@gutentype/server/lib/keys.ts";
import {
  initDatabase,
  keystrokesTable,
  scoreTable,
} from "@gutentype/server/lib/schema.ts";
import { makeKnex } from "@keybr/config";
import { Model } from "objection";
import { read } from "./read-lane.ts";
import { findUser, TestContext } from "./server-harness.ts";

new TestContext();
const john = (await loadBook(Pack.BSB, "john")).chapters[0];
const verse = john.findIndex((text) => [...text].length > 150) + 1;
const text = john[verse - 1];
const length = [...text].length;
const ref = { pack: "bsb", book: "john", chapter: 1, verse } as const;
const epoch = Date.UTC(2025, 0, 1);
const minute = 60_000;

/** This verse with the same time before every key, except the one in the middle. */
const typed = (finishedAt: number, stop: number, each = 150): TypedVerse => ({
  ...ref,
  finishedAt,
  touch: false,
  keys: [...text].map((expected, i) => ({
    expected,
    ms: i === 0 ? 0 : i === 50 ? stop : each,
    ...(i % 40 === 7 ? { wrong: "~" } : {}),
  })),
});
/** Thirty of them an hour apart, so a score rests on them alone. */
const thirty = (stop: number) =>
  Array.from({ length: 30 }, (_, n) => typed(epoch + n * 60 * minute, stop));

/** The same keys through Read itself. `back` is how far the clock goes back before the last key. */
function typeInRead({ keys }: TypedVerse, back = 0) {
  const session = new read.VerseSession(ref, text);
  let at = 1000.25;
  const press = (char: string, timeStamp: number) =>
    session.onInput({
      type: "input",
      inputType: "appendChar",
      timeStamp,
      codePoint: char.codePointAt(0)!,
      timeToType: 0,
    });
  let last;
  for (const [i, { expected, ms, wrong }] of keys.entries()) {
    at += i === keys.length - 1 && back > 0 ? -back : ms;
    if (wrong != null) press(wrong, at);
    last = press(expected, at);
  }
  ok(last?.row);
  return { row: last.row, record: last.record };
}

async function upload(rows: readonly TypedVerse[], email = "user1@keybr.com") {
  const { id } = await findUser(email);
  const { notKept } = await saveKeys(id!, {
    pack: ref.pack,
    rows: rows.map(compactVerse),
  });
  const saved = await Model.knex()(scoreTable)
    .where({ user_id: id! })
    .first("score", "best", "keyboard_verses");
  return { id: id!, notKept, saved };
}

test("a 60-second gap is a 5-second gap in the row and in the replay, and is kept as it was typed", () => {
  const long = typeInRead(typed(0, 60_000));
  const short = typeInRead(typed(0, 5000));
  ok(long.record && short.record);
  equal(long.row.speed, short.row.speed);
  equal(long.row.accuracy, short.row.accuracy);
  equal(long.record.keys[50].ms, 60_000);
  equal(short.record.keys[50].ms, 5000);
  for (const { row, record } of [long, short]) {
    const { time, speed, accuracy, errors } = replay(record!);
    equal(time, (length - 2) * 150 + 5000);
    deepEqual([speed, accuracy], [row.speed, row.accuracy]);
    deepEqual(verseNumbers(record!), { time, speed, accuracy, missed: errors });
  }
  ok(short.row.speed < typeInRead(typed(0, 4999)).row.speed);
});

test("a verse whose timing cannot be recorded has the same cap", () => {
  const long = typeInRead(typed(0, 60_000), 5);
  const short = typeInRead(typed(0, 5000), 5);
  equal(long.record, null);
  equal(short.record, null);
  ok(long.row.speed > 0);
  equal(long.row.speed, short.row.speed);
  equal(long.row.accuracy, short.row.accuracy);
});

test("pausing cannot raise a rank or lower one below a 5-second gap, in the browser and on the server", async () => {
  const facts = { versesIn: () => john.length, textOf: () => text };
  const scores = [];
  for (const [stop, email] of [
    [60_000, "user1@keybr.com"],
    [5000, "user2@keybr.com"],
    [150, "user3@keybr.com"],
  ] as const) {
    const rows = thirty(stop);
    const local = score(rows);
    equal(score(historyOf([], rows, facts).typings).score, local.score);
    const { id, notKept, saved } = await upload(rows, email);
    deepEqual(notKept, []);
    equal(saved.score, local.score);
    equal(saved.best, local.score);
    equal(saved.keyboard_verses, 30);
    const stored = await Model.knex()(keystrokesTable)
      .where({ user_id: id })
      .first("speed", "accuracy");
    deepEqual(
      { ...stored },
      (({ speed, accuracy }) => ({ speed, accuracy }))(replay(rows[0])),
    );
    // Keys come back exactly as they were sent.
    const page = await loadKeys(id, Pack.BSB, null);
    deepEqual(page.rows, rows.map(compactVerse));
    scores.push(local.score!);
  }
  equal(scores[0], scores[1]);
  ok(scores[0] < scores[2], "a stop still costs its 5 seconds");
});

test("a record that is only possible because of its pause counts nowhere", async () => {
  const hidden = typed(epoch, minute, 10);
  // On the clock as typed it is a slow verse.
  ok(timeAsTyped(hidden.keys) * maxVerseWpm > length * 12_000);
  equal(plausiblePace(hidden), false);
  equal(score([hidden]).keyboardVerses, 0);
  const { notKept, saved } = await upload([hidden]);
  deepEqual(notKept, [{ finishedAt: epoch, reason: "pace" }]);
  equal(saved, undefined);
});

test("two verses overlap on the times as typed, whichever is sent first", async () => {
  const first = typed(epoch, 150);
  // Begun a second before the first was finished, with a pause that alone would hide it on the capped clock.
  const second = typed(0, minute);
  const time = timeAsTyped(second.keys);
  const during = { ...second, finishedAt: epoch + time - 1000 };
  const after = { ...second, finishedAt: epoch + time };
  ok(during.finishedAt - replay(during).time > epoch);
  const user = "user1@keybr.com";
  deepEqual((await upload([first], user)).notKept, []);
  deepEqual((await upload([during], user)).notKept, [
    { finishedAt: during.finishedAt, reason: "overlap" },
  ]);
  deepEqual((await upload([after], user)).notKept, []);
  const other = "user2@keybr.com";
  deepEqual((await upload([during], other)).notKept, []);
  deepEqual((await upload([first], other)).notKept, [
    { finishedAt: first.finishedAt, reason: "overlap" },
  ]);
  deepEqual((await upload([first, during], "user3@keybr.com")).notKept, [
    { finishedAt: during.finishedAt, reason: "overlap" },
  ]);
});

test("the limit on a stored speed is the limit on the keys, for a verse of any length", () => {
  const lasting = (size: number, time: number) => {
    const each = Math.floor(time / (size - 1));
    const keys = Array.from({ length: size }, (_, i) => ({
      expected: "a",
      ms: i === 0 ? 0 : i === 1 ? time - each * (size - 2) : each,
    }));
    return { keys };
  };
  for (let size = 2; size <= 600; size++) {
    const least = Math.ceil((size * 12_000) / maxVerseWpm);
    for (const [time, passes] of [
      [least, true],
      [least - 1, false],
    ] as const) {
      const verse = lasting(size, time);
      equal(plausiblePace(verse), passes);
      equal(verseNumbers(verse).speed <= fastestSpeed, passes);
    }
  }
});

test("the command works stored numbers out again, counts what it leaves out of the rank, and can be undone", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "gutentype-rework-"));
  const env = {
    DATABASE_CLIENT: "sqlite",
    DATABASE_FILENAME: join(dir, "database.sqlite"),
  };
  const before = process.env;
  process.env = env;
  const db = makeKnex();
  process.env = before;
  t.after(async () => {
    await db.destroy();
    await rm(dir, { recursive: true, force: true });
  });
  const command = "packages/gutentype-server/lib/cli/rework-numbers.ts";
  const run = (...args: string[]) =>
    execFileSync(
      process.execPath,
      ["--import", "@keybr/tsl", command, ...args],
      {
        cwd: new URL("../../../", import.meta.url),
        env,
        encoding: "utf8",
        stdio: "pipe",
      },
    );
  await initDatabase(db);

  // What the release before kept: every number on the times as typed.
  const paused = thirty(150).map((row, i) =>
    i % 6 === 0 ? typed(row.finishedAt, minute) : row,
  );
  const hidden = typed(epoch + 100 * 60 * minute, minute, 10);
  const people = [
    [...paused, hidden],
    thirty(150),
    paused.slice(0, 3).map((row) => ({ ...row, touch: true })),
  ];
  for (const [i, rows] of people.entries()) {
    await db("user").insert({
      id: i + 1,
      email: `reader${i}@example.com`,
      name: `Reader ${i}`,
      created_at: Date.now(),
    });
    for (const row of rows) {
      const { speed, accuracy } = replayAsTyped(row);
      await db(keystrokesTable).insert({
        ...ref,
        user_id: i + 1,
        finished_at: row.finishedAt,
        touch: row.touch,
        keys: JSON.stringify(compactVerse(row).keys),
        speed,
        accuracy,
      });
    }
  }
  const numbers = async (user_id: number) => {
    const row = await db(scoreTable)
      .where({ user_id })
      .first("score", "best", "keyboard_verses", "dropped");
    return { ...row, dropped: Boolean(row.dropped) };
  };
  const stored = () =>
    db(keystrokesTable).orderBy(["user_id", "finished_at"]).select();
  match(run("--as-typed"), /Numbers changed: 0\./);
  const old = await stored();
  const oldScores = [await numbers(1), await numbers(2), await numbers(3)];
  equal(oldScores[0].keyboard_verses, 31, "the pause hid the fast keys");
  // A best that the numbers no longer reach, and an account taken out of the ranking by hand.
  await db(scoreTable).where({ user_id: 1 }).update({ best: 9999 });
  await db(scoreTable).where({ user_id: 2 }).update({ dropped: true });

  const said = run();
  match(said, /Records read: 64\. Numbers changed: 7\./);
  match(said, /Accounts scored again: 3\./);
  match(said, /Too fast once a stop counts as 5 seconds: 1\./);
  const now = await stored();
  deepEqual(
    now.map(({ keys }) => keys),
    old.map(({ keys }) => keys),
  );
  deepEqual(
    now.map(({ speed, accuracy }) => [speed, accuracy]),
    people.flat().map((row) => {
      const { speed, accuracy } = replay(row);
      return [speed, accuracy];
    }),
  );
  const local = score(people[0]);
  equal(local.keyboardVerses, 30);
  ok(local.score! > oldScores[0].score);
  deepEqual(await numbers(1), {
    score: local.score,
    best: local.score,
    keyboard_verses: 30,
    dropped: false,
  });
  deepEqual(await numbers(2), { ...oldScores[1], dropped: true });
  deepEqual(await numbers(3), oldScores[2]);

  // Once more changes nothing, and the record left out stays out when the next verse arrives.
  match(run(), /Numbers changed: 0\.[^]*5 seconds: 1\./);
  deepEqual(await stored(), now);
  const next = typed(hidden.finishedAt + 60 * minute, 150);
  const body = { pack: ref.pack, rows: [compactVerse(next)] };
  deepEqual(await saveKeys(1, body, db), { notKept: [] });
  equal((await numbers(1)).score, score([...people[0], next]).score);
  equal((await numbers(1)).keyboard_verses, 31);

  // The way back to the release before gives it the numbers it had.
  await db(keystrokesTable).where({ finished_at: next.finishedAt }).delete();
  match(run("--as-typed"), /Numbers changed: 7\./);
  deepEqual(await stored(), old);
  deepEqual(await numbers(1), oldScores[0]);
  throws(() => run("--other"), /usage/);
});
