import { ok } from "node:assert/strict";
import { test } from "node:test";
import { makeTypist, type TypedVerse, verdict } from "@gutentype/engine";
import { deepEqual, equal, isNull, isTrue } from "rich-assert";
import {
  answerOf,
  inSentence,
  sharedAverage,
  timesWords,
  weeksOf,
  weeksShown,
} from "./progress.ts";

const text = "In the beginning was the Word, and the Word was with God.";
const hour = 60 * 60 * 1000;
const day = 24 * hour;
const today = new Date(2026, 5, 24, 15).getTime();

/** `count` verses an hour apart, the last of them at `end`. */
const typed = (
  count: number,
  end: number,
  { wpm, touch = false }: { wpm: number; touch?: boolean },
): TypedVerse[] => {
  const typist = makeTypist({ seed: count, wpm, missRate: 0.05 });
  return Array.from({ length: count }, (_, i) =>
    typist.verse(
      { pack: "bsb", book: "john", chapter: 1, verse: 1 },
      text,
      end - (count - 1 - i) * hour,
      touch,
    ),
  );
};

test("ISC-160: before 200 verses it is too early, with how many there are and how many it takes", () => {
  deepEqual(answerOf(verdict([], today)), {
    status: "early",
    typed: 0,
    need: 200,
  });
  deepEqual(
    answerOf(
      verdict(
        [
          ...typed(150, today, { wpm: 40 }),
          ...typed(90, today, { wpm: 40, touch: true }),
        ],
        today,
      ),
    ),
    { status: "early", typed: 150, need: 200 },
  );
});

test("ISC-160: the answer's directions are those of the whole numbers it shows", () => {
  const answer = answerOf(
    verdict(
      [
        ...typed(100, today - 30 * day, { wpm: 40 }),
        ...typed(100, today, { wpm: 50 }),
      ],
      today,
    ),
  );
  ok(answer.status === "better");
  equal(answer.baseline, "four-weeks");
  equal(answer.speed.way, "up");
  isTrue(answer.speed.now > answer.speed.then);

  const same = answerOf({
    status: "flat",
    remaining: 0,
    baseline: "first",
    then: { speed: 201, accuracy: 0.951, score: 30 },
    now: { speed: 199, accuracy: 0.949, score: 30 },
  });
  ok(same.status === "flat");
  deepEqual(same.speed, { now: 40, then: 40, way: "same" });
  deepEqual(same.accuracy, { now: 95, then: 95, way: "same" });
});

test("the weeks end with today, a week without typing is left out, and a phone's verses are not in them", () => {
  const weeks = weeksOf(
    [
      ...typed(5, today - 50 * day, { wpm: 20 }),
      ...typed(5, today - 15 * day, { wpm: 40 }),
      ...typed(5, today - 8 * day, { wpm: 90, touch: true }),
      ...typed(5, today, { wpm: 50 }),
    ],
    today,
  );
  deepEqual(
    weeks.map(({ at }) => at),
    [weeksShown - 3, weeksShown - 1],
  );
  equal(weeks[1].start.getTime(), new Date(2026, 5, 18).getTime());
  isTrue(weeks[1].speed > weeks[0].speed);
  isTrue(weeks.every(({ accuracy }) => accuracy > 50 && accuracy <= 100));
  deepEqual(weeksOf([], today), []);
});

test("one average stands under the list only when the spots share it", () => {
  const a = { speed: 250, missRate: 0.04, samples: 500 };
  deepEqual(sharedAverage([a, { ...a, speed: 251 }]), { speed: 50, missed: 4 });
  isNull(sharedAverage([a, { ...a, speed: 300 }]));
  isNull(sharedAverage([]));
});

test("how many times as often is a whole number, but for the small ones", () => {
  deepEqual([1.38, 1.97, 2.42, 3.4, 13.2, 1204.4].map(timesWords), [
    "1.4",
    "2",
    "2.4",
    "3",
    "13",
    "1,204",
  ]);
});

test("a spot's name inside a sentence keeps everything but its capital", () => {
  equal(inSentence("The word “LORD”"), "the word “LORD”");
  equal(inSentence("Quote marks"), "quote marks");
});
