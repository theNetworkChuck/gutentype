import {
  deepStrictEqual,
  equal,
  notDeepStrictEqual,
  ok,
} from "node:assert/strict";
import { test } from "node:test";
import {
  lesson,
  spotId,
  spotName,
  type VerseIndex,
  type WeakSpot,
} from "../index.ts";

const ref = { pack: "sample", book: "example", chapter: 1 };
const spot = { level: "word", value: "test" } as const;
const weak: WeakSpot = {
  spot,
  name: spotName(spot),
  closed: false,
  closedAt: null,
  then: { speed: 125, missRate: 0.2, samples: 10 },
  now: { speed: 150, missRate: 0.1, samples: 20 },
  average: { speed: 250, missRate: 0.05, samples: 200 },
};
const verses = [
  "Other.",
  "Test one.",
  "Test two.",
  "Test three.",
  "Test four.",
  "Test five.",
].map((text, i) => ({
  book: ref.book,
  chapter: ref.chapter,
  verse: i + 1,
  text,
}));
const index: VerseIndex = {
  pack: ref.pack,
  verses,
  bySpot: {
    [spotId(weak.spot)]: [
      [1, 1],
      [2, 1],
      [3, 1],
      [4, 1],
      [5, 1],
    ],
  },
};
test("ISC-153: sample only this spot's postings without replacement or changes to the pack", () => {
  const original = structuredClone(index);
  const next = lesson(index, weak, () => 0);
  ok(next);
  equal(next.pack, ref.pack);
  equal(next.spot, weak);
  equal(next.verses.length, 4);
  equal(new Set(next.verses).size, 4);
  for (const verse of next.verses) ok(verses.slice(1).includes(verse));
  deepStrictEqual(
    next,
    lesson(index, weak, () => 0),
  );
  notDeepStrictEqual(next.verses, lesson(index, weak, () => 0.99)?.verses);
  deepStrictEqual(index, original);
});

test("the reason compares current and usual words per minute and gives the current miss rate", () => {
  const next = lesson(index, weak);
  ok(next);
  ok(next.reason.includes(weak.name));
  ok(
    next.reason.includes("30") &&
      next.reason.includes("50") &&
      next.reason.includes("10%"),
  );
  const mistakesOnly = lesson(index, {
    ...weak,
    now: { ...weak.now, speed: 250 },
  });
  ok(mistakesOnly && !mistakesOnly.reason.includes("slows"));
});

test("no lesson for a closed spot or without four indexed matches", () => {
  equal(lesson(index, { ...weak, closed: true }), null);
  equal(lesson({ ...index, bySpot: {} }, weak), null);
  equal(
    lesson(
      {
        ...index,
        bySpot: {
          [spotId(spot)]: [
            [1, 1],
            [2, 1],
            [3, 1],
          ],
        },
      },
      weak,
    ),
    null,
  );
  equal(lesson({ ...index, verses: [] }, weak), null);
});
