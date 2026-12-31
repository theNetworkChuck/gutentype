import { deepStrictEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import { score, scoreOf, type ScoreRow } from "@gutentype/engine";

const rows = (
  n: number,
  wpm: number,
  accuracy: number,
  touch = false,
): ScoreRow[] =>
  Array.from({ length: n }, (_, finishedAt) => ({
    finishedAt,
    touch,
    speed: 5 * wpm,
    accuracy,
  }));

test("one score from characters per minute and accuracy, rounded only at the end", () => {
  equal(scoreOf(200, 0.92), 311);
  equal(scoreOf(290, 0.96), 513);
  equal(scoreOf(400, 0.98), 753);
  equal(scoreOf(0, 1), 0);
  equal(scoreOf(224.75, 0.955), 392);
});

test("the first keyboard verse has a score, 25 are counted for the rank, and touch alone has neither", () => {
  const touch = rows(250, 80, 1, true);
  equal(score([]).remaining, 25);
  equal(score([]).score, null);
  equal(score([]).needsKeyboard, false);
  equal(score(touch).score, null);
  equal(score(touch).needsKeyboard, true);
  const few = score([...touch, ...rows(24, 40, 0.92)]);
  equal(few.needsKeyboard, false);
  equal(few.remaining, 1);
  equal(few.score, 311);
  equal(score([...touch, ...rows(1, 40, 0.92)]).score, 311);
  const enough = score([...rows(25, 40, 0.92), ...touch]);
  equal(enough.score, 311);
  equal(enough.keyboardVerses, 25);
  equal(enough.remaining, 0);
});

test("the latest 100 keyboard typings count equally across packs and repeats", () => {
  const recent = rows(100, 80, 0.98).map((row, i) => ({
    ...row,
    pack: i % 2 ? "bsb" : "kjv",
    book: "john",
    chapter: 1,
    verse: 1,
    finishedAt: 500 + i,
  }));
  const extra = rows(200, 20, 0.1);
  const history = Object.freeze([
    ...recent.reverse(),
    ...extra,
    ...rows(700, 10, 0.6, true),
  ]);
  equal(score(history).keyboardVerses, 300);
  equal(score(history).score, 753);
  const other = history.map((row) => ({
    ...row,
    verses: 30_000,
    streak: 300,
    lessons: 100,
    closed: 50,
    score: 999,
  }));
  deepStrictEqual(score(other), score(history));
});

test("average the verse speeds and accuracies before applying the formula", () => {
  const result = score([...rows(20, 30, 1), ...rows(20, 50, 0.5)]);
  equal(result.speed, 200);
  equal(result.accuracy, 0.75);
  equal(result.score, 169);
});

test("a Read record replays its keys, ignoring any numbers attached by the caller", () => {
  const records = rows(25, 200, 1).map((row) => ({
    ...row,
    pack: "kjv",
    book: "john",
    chapter: 1,
    verse: 1,
    keys: [
      { expected: "a", ms: 0 },
      { expected: "b", ms: 400, wrong: "x" },
    ],
  }));
  const result = score(records);
  equal(result.speed, 300);
  equal(result.accuracy, 0.5);
  equal(result.score, 75);
});
