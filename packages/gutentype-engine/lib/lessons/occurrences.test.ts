import { deepStrictEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import {
  countOccurrences,
  occurrences,
  type Spot,
  timesAsOften,
} from "../index.ts";

const text = "“Go,” he said. ‘The king’s men, HE said.’ Then Theo went.";

const found = (spot: Spot, from = text) =>
  occurrences(from, spot).map(([start, end]) => from.slice(start, end));

test("every place a spot comes in a verse is found, and only those", () => {
  deepStrictEqual(found({ level: "letter", value: "g" }), ["G", "g"]);
  deepStrictEqual(found({ level: "word", value: "he" }), ["he", "HE"]);
  deepStrictEqual(found({ level: "word", value: "king's" }), ["king’s"]);
  deepStrictEqual(found({ level: "word", value: "king" }), []);
  deepStrictEqual(found({ level: "symbol", value: "T" }), ["T", "T", "T"]);
  deepStrictEqual(found({ level: "symbol", value: "." }), [".", ".", "."]);
  equal(found({ level: "symbol", value: "capitals" }).join(""), "GTHETT");
  equal(
    found({ level: "symbol", value: "punctuation" }).join(""),
    "“,”.‘’,.’.",
  );
  equal(
    found({ level: "pattern", value: "word-start" }).join(""),
    "GhsTkmHsTTw",
  );
  deepStrictEqual(found({ level: "pattern", value: "after-comma" }), [
    ",”",
    ", ",
  ]);
  deepStrictEqual(found({ level: "pattern", value: "after-period" }), [
    "T",
    "T",
  ]);
  equal(found({ level: "pattern", value: "quote-marks" }).join(""), "“”‘’");
  // Where they are, and not only what they are.
  deepStrictEqual(occurrences("he and He", { level: "word", value: "he" }), [
    [0, 2],
    [7, 9],
  ]);
});

test("the last third of a long verse is one place, and every key of it counts", () => {
  const spot: Spot = { level: "pattern", value: "last-third" };
  const long = "a".repeat(80) + "b".repeat(41);
  deepStrictEqual(found(spot, long), ["b".repeat(41)]);
  equal(countOccurrences(long, spot), 41);
  deepStrictEqual(found(spot, "a".repeat(119)), []);
  equal(countOccurrences(text, { level: "word", value: "he" }), 2);
});

test("how many times as often is by the key, against the pack without the lesson's own verses", () => {
  const spot: Spot = { level: "letter", value: "b" };
  const lesson = [{ text: "bbaa" }, { text: "baaa" }]; // 3 of 8 keys.
  const rest = ["aaaaaaaaab", "", "aaaaaaaaaa"]; // 1 of 20.
  const pack = [...lesson.map(({ text }) => text), ...rest];
  equal(timesAsOften(lesson, spot, pack)?.toFixed(6), "7.500000");
  const nowhereElse = [...lesson.map(({ text }) => text), "aaaa"];
  equal(timesAsOften(lesson, spot, nowhereElse), null);
  equal(timesAsOften([{ text: "aaaa" }], spot, ["aaaa", "b"]), null);
});
