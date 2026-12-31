/// <reference lib="dom" />
import { test } from "node:test";
import { Pack } from "@gutentype/content";
import {
  createKeysStore,
  historyCounts,
  historyOf,
  plausiblePace,
} from "@gutentype/engine";
import { pastLetters } from "@gutentype/lesson";
import { Layout } from "@keybr/keyboard";
import { Result, TextType } from "@keybr/result";
import { Histogram } from "@keybr/textinput";
import { deepEqual, equal, isFalse, isTrue, rejects } from "rich-assert";
import { scriptureLesson } from "./learn-sim.ts";
import {
  coachBeginner,
  coachSeed,
  coachSeedExpression,
  type LessonRow,
} from "./seed.ts";

const now = Date.UTC(2026, 11, 30, 18);
const facts = { versesIn: () => 0, textOf: () => null };

const resultOf = ({ ts, n, t, e, h }: LessonRow) =>
  new Result(
    Layout.EN_US,
    TextType.GENERATED,
    ts,
    n,
    t,
    e,
    new Histogram(
      Object.entries(h).map(([codePoint, { h, m, t }]) => ({
        codePoint: Number(codePoint),
        hitCount: h,
        missCount: m,
        timeToType: t,
      })),
    ),
  );

test("each count is so many verses with a row and a record each, the last one finished now", async () => {
  for (const count of historyCounts) {
    const { read, records } = await coachSeed(count, now);
    equal(read.length, count);
    equal(records.length, count);
    const { typings, withoutRecord } = historyOf(read, records, facts);
    equal(typings.length, count, "each typing is there once");
    equal(withoutRecord, 0);
    equal(typings.at(-1)!.finishedAt, now);
    isTrue(records.every(plausiblePace));
    // Read keeps one row for a verse, and the keystroke store one record for a moment.
    const places = read.map((v) => [v.pack, v.book, v.chapter, v.verse].join());
    equal(new Set(places).size, count);
    equal(new Set(read.map(({ ts }) => ts)).size, count);
  }
});

test("up to 530 verses end with the whole of Acts 13, and a few begin it", async () => {
  const { chapters } = Pack.BSB.book("acts")!;
  for (const count of [87, 99, 530]) {
    const { read } = await coachSeed(count, now);
    const { book, chapter, verse } = read.at(-1)!;
    deepEqual([book, chapter, verse], ["acts", 13, chapters[12]]);
    const in13 = read.filter((v) => v.book === "acts" && v.chapter === 13);
    equal(in13.length, chapters[12]);
  }
  const { read } = await coachSeed(12, now);
  deepEqual(
    read.map(({ book, chapter, verse }) => [book, chapter, verse]),
    Array.from({ length: 12 }, (_, i) => ["acts", 13, i + 1]),
  );
});

test("only the latest verses have a record when it says so", async () => {
  const { read, records } = await coachSeed(530, now, { withRecords: 87 });
  const { typings, withoutRecord } = historyOf(read, records, facts);
  equal(typings.length, 530);
  equal(withoutRecord, 443);
  equal(typings[442].record, null);
  equal(typings[443].record, records[0]);
  equal((await coachSeed(12, now, { withRecords: 0 })).records.length, 0);
});

test("a seeded person is past the letters by their lessons alone, and the beginner is not", async () => {
  const lesson = await scriptureLesson(Pack.BSB);
  const { lessons } = await coachSeed(1, now);
  isTrue(pastLetters(lesson, lessons.map(resultOf), []));
  isTrue(lessons.every(({ ts }) => ts < now));
  const beginner = coachBeginner(now);
  isTrue(beginner.lessons.length > 0);
  isFalse(
    pastLetters(lesson, beginner.lessons.map(resultOf), beginner.records),
  );
});

test("the expression fills an empty browser, and the app's own store reads the records back", async () => {
  const seed = await coachSeed(12, now);
  const factory = new IDBFactory();
  const run = () =>
    new Function("indexedDB", `return ${coachSeedExpression(seed)}`)(factory);
  equal(await run(), true);
  const store = createKeysStore(factory);
  await store.load();
  const { owner, records, temporary } = store.getSnapshot();
  deepEqual([owner, temporary], [null, false]);
  deepEqual(records, seed.records);
  await rejects(run, /already has 12 typed verses/);
});
