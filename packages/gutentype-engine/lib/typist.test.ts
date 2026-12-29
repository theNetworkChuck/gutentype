import {
  deepStrictEqual,
  equal,
  notDeepStrictEqual,
  ok,
  throws,
} from "node:assert/strict";
import { test } from "node:test";
import {
  keysToClose,
  makeTypist,
  sentencePatterns,
  type Spot,
  spotName,
} from "./index.ts";

const word = { level: "word", value: "day" } as const;
const plain = { seed: 42, wpm: 60, jitter: 0, missRate: 0 };
const exam = { ...plain, weakness: { spot: word, slowdown: 2 } };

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

test("a whole word earns one repetition, and the exam stops at the closing key inside a lesson", () => {
  const dense = keysToClose(exam, () => ["day ".repeat(40), "unused"]);
  equal(dense.closed, true);
  equal(dense.lessons, 1);
  equal(dense.keys, 24 * 4 - 1);
  const sparse = keysToClose(exam, () => "a day");
  equal(sparse.keys, 24 * 5);
  equal(sparse.lessons, 24);
  equal(sparse.closed, true);
  equal(keysToClose({ ...exam, maxKeys: 120 }, () => "a day").closed, true);
  equal(keysToClose({ ...exam, maxKeys: 119 }, () => "a day").closed, false);
  equal(keysToClose(exam, (n) => (n === 0 ? "days" : null)).closed, false);
});

test("the exam counts corrections, learns from the typist's own misses and bounds a never-closing feed", () => {
  const weakness = {
    spot: { level: "letter", value: "q" } as const,
    missRate: 1,
  };
  const trial = () => keysToClose({ ...plain, weakness }, () => "q");
  deepStrictEqual(trial(), trial());
  ok(trial().closed);
  ok(trial().keys > trial().lessons);
  ok(trial().lessons > 24);
  const capped = keysToClose({ ...exam, maxKeys: 17 }, () => "a ".repeat(10));
  equal(capped.closed, false);
  equal(capped.keys, 17);
  equal(keysToClose(exam, () => []).closed, false);
  equal(keysToClose(exam, () => null).keys, 0);
  throws(() =>
    keysToClose(
      { ...plain, weakness: { spot: word, slowdown: 1 } },
      () => "day",
    ),
  );
  throws(() => makeTypist({ ...plain, wpm: 0 }));
});

test("the same exam accepts drills or whole verses at all four levels", () => {
  for (const [spot, text] of [
    [{ level: "letter", value: "q" }, "quick"],
    [word, "day"],
    [{ level: "pattern", value: "after-period" }, "a. B"],
    [{ level: "symbol", value: "capitals" }, "A"],
  ] as const) {
    const options = { seed: 123, weakness: { spot } };
    const focused = keysToClose(options, () => [text, text, text, text]);
    const other = keysToClose(options, () => "other words " + text);
    ok(focused.closed && other.closed);
    ok(focused.keys < other.keys);
  }
});
