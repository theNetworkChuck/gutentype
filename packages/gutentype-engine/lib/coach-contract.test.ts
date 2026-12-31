import { deepEqual, equal, ok, throws } from "node:assert/strict";
import { test } from "node:test";
import {
  asShown,
  createDrillStore,
  createKeptStore,
  type DrillBlocklist,
  drillQuery,
  type DrillRequest,
  type DrillResult,
  historyCounts,
  historyOf,
  holdsStop,
  makeDrill,
  makeTypist,
  meets,
  parseDrillQuery,
  phraseAround,
  plausiblePace,
  replay,
  spotPlaces,
  type TypedVerse,
  typeHistory,
  type VerseFacts,
  verseNumbers,
  type WeekGoal,
  weekOf,
} from "./index.ts";

const ref = { pack: "bsb", book: "acts", chapter: 13, verse: 1 };
const text = "And having vanquished seven nations, He gave them the land.";
const facts: VerseFacts = { versesIn: () => 52, textOf: () => text };
const versesOf = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ ...ref, verse: i + 1, text }));
const rowOf = (record: TypedVerse) => {
  const { pack, book, chapter, verse, finishedAt } = record;
  const { speed, accuracy } = replay(record);
  return { pack, book, chapter, verse, speed, accuracy, ts: finishedAt };
};

test("a verse's quick numbers are the replay's", () => {
  const typist = makeTypist({ seed: 181, missRate: 0.1 });
  for (const words of ["", "A", "An", text]) {
    const record = typist.verse(ref, words, 1);
    const { time, speed, accuracy, errors } = replay(record);
    deepEqual(verseNumbers(record), { time, speed, accuracy, missed: errors });
  }
});

test("ISC-181: a row belongs to its record, also when the record is left out", () => {
  const typist = makeTypist({ seed: 1, missRate: 0.1 });
  const kept = typist.verse(ref, text, 1_000_000);
  const again = typist.verse(ref, text, 2_000_000);
  const touch = typist.verse({ ...ref, verse: 2 }, text, 3_000_000, true);
  const fast = makeTypist({ seed: 2, wpm: 400 }).verse(
    { ...ref, verse: 3 },
    text,
    4_000_000,
  );
  const alone = { ...rowOf(kept), verse: 4, accuracy: 0.9, ts: 500_000 };
  const history = historyOf(
    [again, touch, fast].map(rowOf).concat(alone),
    [again, kept, touch, fast],
    facts,
  );
  deepEqual(
    history.typings.map(({ index, verse, finishedAt, record }) => [
      index,
      verse,
      finishedAt,
      record,
    ]),
    [
      [0, 4, 500_000, null],
      [1, 1, 1_000_000, kept],
      [2, 1, 2_000_000, again],
    ],
  );
  equal(history.withoutRecord, 1);
  deepEqual(history.leftOut, { touch: 1, refused: 1 });
  equal(history.typings[0].length, text.length);
  equal(history.typings[0].missed, Math.round(text.length * 0.1));
  equal(history.typings[1].speed, replay(kept).speed);
  equal(
    historyOf([alone], [], { ...facts, textOf: () => null }).typings[0].missed,
    null,
  );
});

test("a mark is met as the page shows the number, to one decimal", () => {
  equal(asShown("accuracy", 0.97951), 98);
  equal(asShown("speed", 5 * 92.34), 92.3);
  const right = { lever: "accuracy", at: 0.98, above: false } as const;
  equal(meets(right, { speed: 0, accuracy: 0.97951 }), true);
  equal(meets(right, { speed: 0, accuracy: 0.9794 }), false);
  const best = { lever: "speed", at: 5 * 92.34, above: true } as const;
  equal(meets(best, { speed: 5 * 92.33, accuracy: 1 }), false);
  equal(meets(best, { speed: 5 * 92.4, accuracy: 0 }), true);
});

test("a week begins on its Monday", () => {
  equal(weekOf(new Date(2026, 11, 28, 0, 0).getTime()), "2026-12-28");
  equal(weekOf(new Date(2027, 0, 3, 23, 59).getTime()), "2026-12-28");
  equal(weekOf(new Date(2027, 0, 4, 0, 0).getTime()), "2027-01-04");
});

test("a phrase has three words on either side and stays in its verse", () => {
  const at = (word: string) => {
    const start = text.indexOf(word);
    return phraseAround(text, [start, start + word.length]);
  };
  deepEqual(at("vanquished"), {
    text: "And having vanquished seven nations, He",
    start: 0,
    mark: [11, 21],
  });
  deepEqual(at("gave"), {
    text: "seven nations, He gave them the land.",
    start: 22,
    mark: [18, 22],
  });
  // A place that is not a whole word, in code points.
  deepEqual(phraseAround("𝔞 b, c d e f g", [3, 5]), {
    text: "𝔞 b, c d e",
    start: 0,
    mark: [3, 5],
  });
  throws(() => phraseAround("abc", [2, 4]), RangeError);
});

test("the places of a spot are counted in code points", () => {
  deepEqual(spotPlaces("𝔞 Him, him", { level: "word", value: "him" }), [
    [2, 5],
    [7, 10],
  ]);
});

test("a drill's address says the same drill when it is read", () => {
  const drills: DrillRequest[] = [
    { kind: "clean" },
    { kind: "fast" },
    { kind: "words", pack: "bsb", book: "2-timothy", chapter: 3 },
    { kind: "spot", spot: { level: "word", value: "lord's" } },
    { kind: "spot", spot: { level: "symbol", value: "&" } },
    { kind: "spot", spot: { level: "pattern", value: "after-comma" } },
  ];
  for (const drill of drills)
    deepEqual(parseDrillQuery(new URLSearchParams(drillQuery(drill))), drill);
  for (const query of [
    "",
    "drill=levels",
    "drill=words&pack=bsb&book=acts&chapter=0",
    "drill=words&pack=bsb&chapter=1",
    "drill=spot&level=pattern&value=toString",
    "drill=spot&level=letter",
  ])
    equal(parseDrillQuery(new URLSearchParams(query)), null, query);
});

test("ISC-197: a drill's blocklist names its translation, and nothing typed is no drill", () => {
  const blocked: DrillBlocklist = {
    pack: "bsb",
    blocklist: [],
    divineNames: [],
  };
  equal(makeDrill({ kind: "clean" }, historyOf([], [], facts), blocked), null);
});

test("what is kept belongs to one owner, and a week's goal does not move", () => {
  const store = createKeptStore(null);
  const mark = { lever: "speed", at: 400, above: true } as const;
  const goal: WeekGoal = { week: "2026-12-28", mark, chapters: 2 };
  store.chooseMark("a", mark);
  store.keepGoal("a", goal);
  store.keepGoal("a", { ...goal, chapters: 1 });
  equal(store.mark("a"), mark);
  equal(store.goal("a", goal.week), goal);
  equal(store.goal("a", "2027-01-04"), null);
  equal(store.mark(null), null);
  equal(store.goal("b", goal.week), null);
  store.forget("a");
  equal(store.mark("a"), null);
  equal(store.goal("a", goal.week), null);
});

test("a drill's result belongs to one owner, and is kept as it goes", async () => {
  const store = createDrillStore(null);
  const result: DrillResult = {
    id: "1",
    at: 1,
    request: { kind: "clean" },
    finished: false,
    passed: false,
    items: [],
  };
  equal(store.view("a").pending, true);
  await store.load("a");
  await store.keep("a", result);
  await store.keep("a", { ...result, finished: true });
  deepEqual(store.view("a").results, [{ ...result, finished: true }]);
  await store.load("b");
  deepEqual(store.view("b"), { results: [], pending: false });
  await store.forget("a");
  deepEqual(store.view("a").results, []);
});

test("a seeded history is flat typing at a person's pace, a sitting a day, with no two verses at once", () => {
  deepEqual(historyCounts, [1, 12, 87, 99, 530, 31_102]);
  const until = Date.UTC(2026, 11, 30, 18);
  const verses = versesOf(530);
  const typed = typeHistory(verses, { until });
  deepEqual(typed, typeHistory(verses, { until }));
  equal(typed.length, 530);
  equal(typed.at(-1)!.finishedAt, until);
  equal("text" in typed[0], false);
  const began = ({ finishedAt, keys }: TypedVerse) =>
    finishedAt - keys.reduce((sum, { ms }) => sum + ms, 0);
  for (let i = 1; i < typed.length; i++)
    ok(began(typed[i]) > typed[i - 1].finishedAt);
  ok(typed.every((row) => plausiblePace(row) && !holdsStop(row.keys)));
  const dates = typed.map(({ finishedAt }) =>
    new Date(finishedAt).toISOString().slice(0, 10),
  );
  equal(new Set(dates).size, 18);
  const speeds = typed.map((row) => verseNumbers(row).speed / 5);
  const mean = speeds.reduce((a, b) => a + b) / speeds.length;
  const swing = Math.sqrt(
    speeds.reduce((sum, x) => sum + (x - mean) ** 2, 0) / speeds.length,
  );
  ok(Math.abs(mean - 90) < 4, `mean ${mean}`);
  ok(Math.abs(swing - 14) < 2.5, `swing ${swing}`);
  for (const count of [1, 12]) {
    const few = typeHistory(verses.slice(0, count), { until });
    equal(few.length, count);
    equal(few.at(-1)!.finishedAt, until);
  }
});
