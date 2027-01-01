/* ISC-213 and ISC-214: which verses are today's, and the minutes that count beside them. */
import { test } from "node:test";
import { equal } from "rich-assert";
import { defaultGoal, verseGoal } from "./daily/daily-goal.ts";
import { goalOfSettings } from "./days/store.ts";
import { versesOn } from "./verses-today.ts";

const now = new Date(2027, 0, 1, 15, 0, 0);
const row = (verse: number, at = now, pack = "bsb") => ({
  pack,
  book: "john",
  chapter: 1,
  verse,
  speed: 200,
  accuracy: 1,
  ts: at.getTime(),
});

test("each verse of today counts once, whatever the translation", () => {
  equal(verseGoal, 5);
  equal(versesOn([], now), 0);
  equal(versesOn([row(1), row(2), row(2), row(2, now, "kjv")], now), 2);
});

test("today is the local day, from midnight to midnight", () => {
  const rows = [
    row(1, new Date(2026, 11, 31, 23, 59, 59)),
    row(2, new Date(2027, 0, 1, 0, 0, 0)),
    row(3, new Date(2027, 0, 1, 23, 59, 59)),
    row(4, new Date(2027, 0, 2, 0, 0, 0)),
  ];
  equal(versesOn(rows, now), 2);
});

test("ten minutes unless the person set their own", () => {
  equal(defaultGoal, 10);
  equal(goalOfSettings({}), 10);
  equal(goalOfSettings({ "lesson.dailyGoal": 45 }), 45);
  equal(goalOfSettings({ "lesson.dailyGoal": 0 }), 0);
});
