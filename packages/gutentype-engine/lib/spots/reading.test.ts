import { deepStrictEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import { type Keystroke } from "../record.ts";
import { reading, wordKind, wordsIn } from "./reading.ts";

const keys = (text: string, late: Record<number, number> = {}): Keystroke[] =>
  [...text].map((expected, i) => ({
    expected,
    ms: i === 0 ? 0 : (late[i] ?? 200),
  }));
const read = (typed: Keystroke[]) =>
  reading({
    pack: "bsb",
    book: "john",
    chapter: 1,
    verse: 1,
    finishedAt: 1,
    touch: false,
    keys: typed,
  });

test("a stop has no time, and its miss still counts", () => {
  const typed = keys("We gaze.", { 5: 5001 });
  typed[5] = { ...typed[5], wrong: "x" };
  const z = read(typed).groups.get("letter:z")!;
  equal(typed[5].expected, "z");
  deepStrictEqual(
    [...z.parts.values()],
    [{ keys: 1, misses: 1, timed: 0, ms: 0 }],
  );
  const slow = read(keys("We gaze.", { 5: 5000 })).groups.get("letter:z")!;
  deepStrictEqual(
    [...slow.parts.values()],
    [{ keys: 1, misses: 0, timed: 1, ms: 5000 }],
  );
});

test("a verse's pace is that of its plain keys: neither capitals nor marks slow it", () => {
  const text = "so Paul, Mark.";
  const marks = Object.fromEntries(
    [...text].flatMap((char, i) => (/[A-Z,.]/.test(char) ? [[i, 900]] : [])),
  );
  equal(read(keys(text, marks)).pace, 200);
});

test("words are of one kind by their letters and the ones that need Shift, but for the first key", () => {
  const kinds = wordsIn(keys("Then Paul's LORD went")).map(wordKind);
  deepStrictEqual(kinds, [
    { letters: 4, shift: "aaaa" },
    { letters: 5, shift: "Aaaaa" },
    { letters: 4, shift: "AAAA" },
    { letters: 4, shift: "aaaa" },
  ]);
});
