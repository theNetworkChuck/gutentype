/* ISC-181: one history, every typing once. */
import { deepEqual, equal, ok } from "node:assert/strict";
import { test } from "node:test";
import { loadBook, Pack } from "@gutentype/content";
import {
  finishedChapters,
  historyOf,
  makeTypist,
  replay,
  type TypedVerse,
  type VerseFacts,
} from "@gutentype/engine";
import { coachSeed } from "@gutentype/tools/lib/seed.ts";
import {
  bible,
  chapterOf,
  latestRows,
  madeRow,
  rowOf,
} from "./coach-helpers.ts";

const now = new Date(2026, 11, 30, 18).getTime();
const text = (await loadBook(Pack.BSB, "john")).chapters[0][0];
const john = { pack: "bsb", book: "john", chapter: 1, verse: 1 };
const typist = makeTypist({ seed: 181, wpm: 80, missRate: 0.05 });

test("443 rows without records and 87 with both are 530 verses, each with its record's numbers where it has one", async () => {
  const { read, records } = await coachSeed(530, now, { withRecords: 87 });
  equal(read.length, 530);
  equal(records.length, 87);
  const { typings, withoutRecord, leftOut } = historyOf(read, records, bible);
  equal(typings.length, 530);
  equal(withoutRecord, 443);
  deepEqual(leftOut, { touch: 0, refused: 0 });
  equal(typings.filter(({ record }) => record != null).length, 87);
  const last = typings.at(-1)!;
  equal(last.record, records.at(-1));
  equal(last.speed, replay(records.at(-1)!).speed);
  equal(last.accuracy, replay(records.at(-1)!).accuracy);
  ok(typings.every(({ index }, i) => index === i));
  ok(
    typings.every(
      ({ finishedAt }, i) => i === 0 || finishedAt >= typings[i - 1].finishedAt,
    ),
  );
});

test("one verse typed three times is three typings, with the one row that Read keeps of it", () => {
  const records = [1, 2, 3].map((n) => typist.verse(john, text, n * 100_000));
  const rows = latestRows(records.map(rowOf));
  equal(rows.length, 1);
  const { typings, withoutRecord } = historyOf(rows, records, bible);
  equal(typings.length, 3);
  equal(withoutRecord, 0);
});

test("a typing left out as a record does not come back through its row, and an older row of the verse is another typing", () => {
  const touch = typist.verse(john, text, 200_000, true);
  const fast = makeTypist({ seed: 3, wpm: 400 }).verse(
    { ...john, verse: 2 },
    text,
    300_000,
  );
  const none = historyOf([touch, fast].map(rowOf), [touch, fast], bible);
  equal(none.typings.length, 0);
  equal(none.withoutRecord, 0);
  deepEqual(none.leftOut, { touch: 1, refused: 1 });
  const older = madeRow(john, 100_000, 80, 97);
  equal(historyOf([older], [touch], bible).typings.length, 1);
});

test("the same row or the same record given twice is one typing", () => {
  const record = typist.verse(john, text, 100_000);
  const row = madeRow({ ...john, verse: 2 }, 200_000, 80, 97);
  const { typings, withoutRecord } = historyOf(
    [row, { ...row }, rowOf(record)],
    [record, { ...record }],
    bible,
  );
  equal(typings.length, 2);
  equal(withoutRecord, 1);
});

test("ISC-207: the keys of a record are read once, however often the history is made", () => {
  let reads = 0;
  const { keys, ...rest } = typist.verse(john, text, 100_000);
  const record: TypedVerse = {
    ...rest,
    get keys() {
      reads++;
      return keys;
    },
  };
  const first = historyOf([], [record], bible);
  const once = reads;
  ok(once > 0);
  const again = historyOf([], [record], bible);
  equal(reads, once);
  deepEqual(again.typings[0].speed, first.typings[0].speed);
});

test("a chapter is finished when the history first holds all its verses, with the numbers it had then", () => {
  const verses = chapterOf("2-timothy", 3);
  const facts: VerseFacts = { ...bible, textOf: () => "x".repeat(100) };
  const rows = verses.map((verse, i) =>
    madeRow(verse, (i + 1) * 100_000, 80 + i, 98),
  );
  const [chapter, ...more] = finishedChapters(historyOf(rows, [], facts));
  equal(more.length, 0);
  equal(chapter.finishedAt, rows.at(-1)!.ts);
  equal(chapter.end, verses.length - 1);
  equal(chapter.missed, 2 * verses.length);
  equal(Math.round(chapter.speed / 5), 80 + (verses.length - 1) / 2);
  ok(Math.abs(chapter.accuracy - 0.98) < 1e-12);
  deepEqual(
    chapter.typings.map(({ verse }) => verse),
    verses.map(({ verse }) => verse),
  );

  equal(finishedChapters(historyOf(rows.slice(1), [], facts)).length, 0);

  // Verse 2 twice before the end: the later one counts. Verse 1 again after the end: nothing changes.
  const twice = [
    ...rows,
    madeRow(verses[1], 250_000, 200, 100),
    madeRow(verses[0], 99_000_000, 10, 50),
  ];
  const [same] = finishedChapters(historyOf(twice, [], facts));
  equal(same.finishedAt, chapter.finishedAt);
  equal(same.typings.length, verses.length);
  equal(same.typings[1].speed, 1000);
  equal(same.typings[0].speed, 400);
});

test("a chapter with a verse the translation leaves out is finished without it, and two translations do not add up", () => {
  const verses = chapterOf("acts", 8); // Without verse 37 in the BSB.
  equal(verses.length, 39);
  const rows = verses.map((verse, i) => madeRow(verse, i + 1, 80, 98));
  equal(finishedChapters(historyOf(rows, [], bible)).length, 1);
  const half = rows.map((row, i) => (i % 2 ? { ...row, pack: "kjv" } : row));
  equal(finishedChapters(historyOf(half, [], bible)).length, 0);
});
