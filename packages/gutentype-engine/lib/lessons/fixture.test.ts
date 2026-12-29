import { deepStrictEqual, equal, ok } from "node:assert/strict";
import { test } from "node:test";
import {
  lesson,
  spotId,
  spotName,
  type VerseIndex,
  type WeakSpot,
} from "../index.ts";

// 4b replaces the fixture with the evidence tests for indexed selection.
test("the lesson fixture gives four whole indexed verses and a reason", () => {
  const ref = { pack: "bsb", book: "john", chapter: 1 };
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
  const verses = ["Test one.", "Test two.", "Test three.", "Test four."].map(
    (text, i) => ({
      book: ref.book,
      chapter: ref.chapter,
      verse: i + 1,
      text,
    }),
  );
  const index: VerseIndex = {
    pack: ref.pack,
    verses,
    bySpot: {
      [spotId(weak.spot)]: [
        [0, 1],
        [1, 1],
        [2, 1],
        [3, 1],
      ],
    },
  };
  const next = lesson(index, weak);
  ok(next);
  equal(next.pack, ref.pack);
  deepStrictEqual(next.verses, verses);
  ok(next.reason.includes(weak.name));
  ok(
    next.reason.includes("30") &&
      next.reason.includes("50") &&
      next.reason.includes("10%"),
  );
  equal(lesson({ ...index, verses: [], bySpot: {} }, weak), null);
});
