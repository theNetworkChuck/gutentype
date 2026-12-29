import { deepStrictEqual, equal, throws } from "node:assert/strict";
import { test } from "node:test";
import { makeStats, TextInput, textInputSettings } from "@keybr/textinput";
import {
  compactVerse,
  expandKeys,
  expandVerse,
  recordVerse,
  replay,
} from "./index.ts";

const row = { pack: "bsb", book: "john", chapter: 1, verse: 1, ts: 2000 };

test("the pack spelling survives normalized input, a miss and fractional key times", () => {
  const input = new TextInput("“Hi”", textInputSettings);
  let at = 100.2;
  for (const char of '"zHi"') {
    input.appendChar(at, char.codePointAt(0)!, 99);
    at += 91.4;
  }
  const record = recordVerse(
    row,
    false,
    "“Hi”",
    input.steps,
    new Map([[1, "z"]]),
  );
  deepStrictEqual(compactVerse(record), {
    pack: row.pack,
    book: row.book,
    chapter: 1,
    verse: 1,
    finishedAt: row.ts,
    touch: false,
    keys: ["“Hi”", [0, 183, 91, 92], [[1, "z"]]],
  });
  const stats = makeStats(input.steps);
  equal(replay(record).time, stats.time);
  equal(replay(record).speed, stats.speed);
  equal(replay(record).accuracy, 0.75);
});

test("a skipped key is still an error, without inventing a wrong character", () => {
  const input = new TextInput("abc d", textInputSettings);
  input.appendChar(42, 97, 0);
  input.appendChar(112, 32, 70);
  input.appendChar(202, 100, 90);
  const record = recordVerse(row, true, "abc d", input.steps, new Map());
  const saved = JSON.stringify(compactVerse(record));
  const restored = expandVerse(JSON.parse(saved));
  deepStrictEqual(restored, record);
  equal(record.keys[1].wrong, null);
  equal(replay(restored).errors, 2);
  equal(replay(restored).accuracy, makeStats(input.steps).accuracy);
  equal(replay(restored).speed, makeStats(input.steps).speed);
});

test("compact records count code points and strip unrelated fields", () => {
  const raw = {
    ...row,
    finishedAt: row.ts,
    touch: false,
    keys: ["a😀", [0, 85], [[1, "🙃"]]],
    score: 999,
  };
  const record = expandVerse(raw);
  equal(record.keys.length, 2);
  equal(record.keys[1].wrong, "🙃");
  equal("score" in record, false);
  equal("ts" in record, false);
  equal(
    "score" in compactVerse({ ...record, ...raw, keys: record.keys }),
    false,
  );
});

test("incomplete, malformed or ambiguous records cannot silently change a score", () => {
  throws(() => recordVerse(row, false, "ab", [], new Map()));
  for (const keys of [
    null,
    [],
    ["", [], []],
    ["ab", [0], []],
    ["ab", [20, 20], []],
    ["ab", [0, -2], []],
    ["ab", [0, 1.2], []],
    ["ab", [0, Infinity], []],
    ["ab", [0, 2], [[0, "xx"]]],
    ["ab", [0, 2], [[2, "z"]]],
    [
      "ab",
      [0, 2],
      [
        [0, "x"],
        [0, "z"],
      ],
    ],
    ["ab", [0, 2], [[0, "x", "z"]]],
  ])
    throws(() => expandKeys(keys));
  const valid = {
    ...row,
    finishedAt: row.ts,
    touch: false,
    keys: ["ab", [0, 100], []],
  };
  for (const invalid of [
    null,
    {},
    { ...valid, finishedAt: NaN },
    { ...valid, pack: "" },
    { ...valid, verse: 0 },
    { ...valid, touch: "false" },
  ])
    throws(() => expandVerse(invalid));
});
