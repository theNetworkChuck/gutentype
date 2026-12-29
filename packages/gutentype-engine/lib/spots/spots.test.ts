import { deepStrictEqual, equal, ok } from "node:assert/strict";
import { test } from "node:test";
import { makeTypist, type Spot, spots } from "../index.ts";

const ref = { pack: "bsb", book: "john", chapter: 1, verse: 1 };
const plain = { seed: 152, jitter: 0, missRate: 0 };
const target = { level: "letter", value: "v" } as const;
const text = "We travel by the shore at dawn.";

test("a single outlier among ordinary readings never creates a spot", () => {
  const regular = makeTypist(plain);
  const slow = makeTypist({
    ...plain,
    weaknesses: [{ spot: target, slowdown: 40 }],
  });
  const rows = Array.from({ length: 64 }, (_, i) =>
    (i === 31 ? slow : regular).verse(ref, text, (i + 1) * 60_000),
  );
  deepStrictEqual(spots([]), []);
  deepStrictEqual(spots(rows), []);
  deepStrictEqual(spots(rows.map((row) => ({ ...row, touch: true }))), []);
});

test("skips count as misses, the initial zero interval never adds speed", () => {
  const regular = makeTypist(plain);
  const rows = Array.from({ length: 32 }, (_, i) => {
    const row = regular.verse(ref, text, (i + 1) * 60_000);
    return {
      ...row,
      keys: row.keys.map((k) =>
        k.expected === "v" ? { ...k, wrong: null } : k,
      ),
    };
  });
  const [item] = spots(rows);
  deepStrictEqual(item.spot, target);
  deepStrictEqual(item.now, { speed: 250, missRate: 1, samples: 32 });
  equal(item.average.speed, 250);
  equal(item.average.missRate, 1 / text.length);
});

test("rare evidence survives a long gap without counting unrelated verses", () => {
  const regular = makeTypist(plain);
  const slow = makeTypist({
    ...plain,
    weaknesses: [{ spot: target, slowdown: 2 }],
  });
  const rows = Array.from({ length: 32 }, (_, i) =>
    slow.verse(ref, text, (i + 1) * 20 * 60_000),
  );
  const gap = Array.from({ length: 600 }, (_, i) =>
    regular.verse(ref, "They came to the shore.", (i + 1) * 60_000 + 30_000),
  );
  const expected = spots(rows);
  deepStrictEqual(
    expected.map((s) => s.spot),
    [target],
  );
  deepStrictEqual(spots([...rows, ...gap]), expected);
});

for (const [spot, sentence, matches] of [
  [
    { level: "word", value: "don't" },
    "They don’t stop, and they DON'T turn.",
    2,
  ],
  [{ level: "pattern", value: "after-comma" }, "One, two,three.", 2],
  [
    { level: "pattern", value: "after-period" },
    "They rest. “Go.” Then they go. next",
    2,
  ],
  [
    { level: "pattern", value: "quote-marks" },
    "“It’s fine,” he said. 'Yes.'",
    4,
  ],
  [{ level: "pattern", value: "last-third" }, "😀".repeat(120), 40],
  [
    { level: "symbol", value: "A" },
    "They came to Athens from another city.",
    1,
  ],
] as const satisfies readonly [Spot, string, number][]) {
  test(`spot boundaries in code points: ${spot.value}`, () => {
    const typist = makeTypist({
      ...plain,
      weaknesses: [{ spot, missRate: 1 }],
    });
    const rows = Array.from({ length: 32 }, (_, i) =>
      typist.verse(ref, sentence, (i + 1) * 60_000),
    );
    const list = spots(rows);
    deepStrictEqual(
      list.map((s) => s.spot),
      [spot],
    );
    equal(list[0].now.samples, matches * rows.length);
    equal(list[0].now.missRate, 1);
    ok(list[0].now.speed > 0);
    if (spot.value === "last-third") {
      deepStrictEqual(
        spots(rows.map((row) => ({ ...row, keys: row.keys.slice(0, 119) }))),
        [],
      );
    }
  });
}
