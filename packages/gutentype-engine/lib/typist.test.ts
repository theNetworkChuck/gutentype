import {
  deepStrictEqual,
  equal,
  notDeepStrictEqual,
  ok,
  throws,
} from "node:assert/strict";
import { test } from "node:test";
import { makeTypist, sentencePatterns, type Spot, spotName } from "./index.ts";

const word = { level: "word", value: "day" } as const;
const plain = { seed: 42, wpm: 60, jitter: 0, missRate: 0 };

test("the same seed reproduces a stream of fabricated readings, with one wrong key per miss", () => {
  const text = "One day, two days. One day!";
  const ref = { pack: "bsb", book: "john", chapter: 1, verse: 1 };
  const type = (seed: number) => {
    const typist = makeTypist({ seed, missRate: 0.5 });
    return [typist.verse(ref, text, 1), typist.verse(ref, text, 2, true)];
  };
  const record = type(100);
  deepStrictEqual(record, type(100));
  notDeepStrictEqual(record, type(101));
  notDeepStrictEqual(record[0].keys, record[1].keys);
  equal(record[1].touch, true);
  ok(record[0].keys.some((key) => key.wrong));
  for (const { expected, wrong } of record[0].keys) {
    if (wrong != null) ok([...wrong].length === 1 && wrong !== expected);
  }
});

test("planted truth covers four levels and every sentence pattern, in code points", () => {
  const marked = (spot: Spot, text: string) =>
    makeTypist({
      ...plain,
      weaknesses: [{ spot, missRate: 1 }],
    })
      .type(text)
      .map((key) => (key.wrong ? key.expected : "_"))
      .join("");
  equal(marked({ level: "letter", value: "b" }, "AbB"), "_bB");
  equal(marked(word, "Day days DAY"), "Day______DAY");
  equal(marked({ level: "symbol", value: "capitals" }, "Ab. CD"), "A___CD");
  equal(marked({ level: "symbol", value: "punctuation" }, "Ab. C!"), "__.__!");
  equal(marked({ level: "symbol", value: "!" }, "!.?"), "!__");
  equal(
    marked({ level: "pattern", value: "word-start" }, "A cat’s paw"),
    "A_c_____p__",
  );
  equal(marked({ level: "pattern", value: "after-comma" }, "A, b,c"), "__ __c");
  equal(
    marked({ level: "pattern", value: "after-period" }, "a. “B” C. d"),
    "____B______",
  );
  equal(marked({ level: "pattern", value: "quote-marks" }, "“It’s”"), "“____”");
  equal(
    marked({ level: "pattern", value: "last-third" }, "😀".repeat(120)),
    "_".repeat(80) + "😀".repeat(40),
  );
  equal(
    marked({ level: "pattern", value: "last-third" }, "a".repeat(119)),
    "_".repeat(119),
  );
  equal(Object.keys(sentencePatterns).length, 5);
  equal(spotName(word), "The word “day”");
});

test("a speed plant and a mistake plant can be made independently on one record", () => {
  const keys = makeTypist({
    ...plain,
    weaknesses: [
      { spot: word, slowdown: 2 },
      { spot: { level: "letter", value: "b" }, missRate: 1 },
    ],
  }).type("a day b");
  deepStrictEqual(
    keys.map((key) => key.ms),
    [0, 200, 400, 400, 400, 200, 200],
  );
  deepStrictEqual(
    keys.map((key) => Boolean(key.wrong)),
    [false, false, false, false, false, false, true],
  );
});

test("a typist has to be possible, and a weakness has to be one", () => {
  throws(() => makeTypist({ ...plain, wpm: 0 }), RangeError);
  throws(
    () => makeTypist({ ...plain, weaknesses: [{ spot: word, slowdown: 1 }] }),
    RangeError,
  );
});
