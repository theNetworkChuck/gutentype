import { test } from "node:test";
import { deepEqual, equal } from "rich-assert";
import {
  chapterText,
  countText,
  dayText,
  directionOf,
  moveText,
  oneDecimal,
  percentText,
  plural,
  secondsText,
  speedText,
  verseText,
} from "./format.ts";

test("speed is said in words a minute and accuracy in percent, each to one decimal", () => {
  equal(speedText(486.5), "97.3");
  equal(speedText(490), "98.0");
  equal(oneDecimal(1.45), "1.5"); // `toFixed` alone says 1.4, and the engine 1.5.
  equal(oneDecimal(-0.04), "0.0");
  equal(percentText(0.9754), "97.5%");
  equal(percentText(1), "100.0%");
});

test("a count agrees with its word", () => {
  equal(countText(31102), "31,102");
  equal(plural(1, "verse"), "1 verse");
  equal(plural(0, "verse"), "0 verses");
  equal(plural(1530, "verse"), "1,530 verses");
  equal(plural(1, "miss", "misses"), "1 miss");
  equal(plural(2, "miss", "misses"), "2 misses");
});

test("seconds have a decimal only where it says something", () => {
  deepEqual([4000, 1000, 1040, 2345, 500].map(secondsText), [
    "4 seconds",
    "1 second",
    "1 second",
    "2.3 seconds",
    "0.5 seconds",
  ]);
});

test("a change has a direction in words", () => {
  deepEqual([3, -12, 0].map(moveText), ["up 3", "down 12", "no change"]);
  deepEqual([0.1, -0.1, 0].map(directionOf), ["up", "down", "same"]);
});

test("a day has its year only where it was another one", () => {
  const today = new Date(2026, 11, 31, 9).getTime();
  equal(dayText(new Date(2026, 10, 3, 23, 59).getTime(), today), "Nov 3");
  equal(dayText(new Date(2025, 10, 3).getTime(), today), "Nov 3, 2025");
});

test("a place has the name its translation gives the book", () => {
  const place = { pack: "bsb", book: "2-timothy", chapter: 1, verse: 7 };
  equal(chapterText(place), "2 Timothy 1");
  equal(verseText({ ...place, pack: "kjv" }), "2 Timothy 1:7");
});
