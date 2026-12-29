import { deepStrictEqual, equal, ok } from "node:assert/strict";
import { test } from "node:test";
import { makeTypist, spots, type Weakness } from "@gutentype/engine";

const ref = { pack: "bsb", book: "john", chapter: 1, verse: 1 };
const spot = { level: "letter", value: "z" } as const;
const start = { spot, slowdown: 2, missRate: 1 };

function batch(
  offset: number,
  weaknesses: Weakness[] = [],
  text = "We gaze at the trees.",
) {
  const typist = makeTypist({
    seed: 159,
    jitter: 0,
    missRate: 0,
    wpm: 60,
    weaknesses,
  });
  return Array.from({ length: 32 }, (_, i) =>
    typist.verse(ref, text, (offset + i + 1) * 60_000),
  );
}

test("ISC-159: close at the exact average of the latest 32 readings with the spot, reopen on a slip", () => {
  const initial = batch(0, [start]);
  const absent = batch(32, [], "We look at the trees.");
  const recovered = batch(64);
  const slip = batch(96, [{ spot, missRate: 1 }]);
  const [open] = spots(initial);
  deepStrictEqual(open.spot, spot);
  deepStrictEqual(open.then, { samples: 32, missRate: 1, speed: 150 });
  equal(open.closedAt, null);
  deepStrictEqual(spots([...initial, ...absent]), [open]);
  const almost = [...initial, ...absent, ...recovered.slice(0, -1)];
  equal(spots(almost)[0].closed, false);
  const fixed = [...initial, ...absent, ...recovered];
  const [closed] = spots(fixed);
  equal(closed.closed, true);
  equal(closed.closedAt, recovered.at(-1)!.finishedAt);
  equal(closed.now.speed, closed.average.speed);
  equal(closed.now.missRate, closed.average.missRate);
  deepStrictEqual(closed.now, { samples: 32, missRate: 0, speed: 300 });
  deepStrictEqual(closed.then, open.then);
  deepStrictEqual(
    spots([...fixed, ...slip.map((row) => ({ ...row, touch: true }))]),
    [closed],
  );
  const reversed = Object.freeze([...fixed, ...slip].reverse());
  const [back] = spots(reversed);
  deepStrictEqual(back.spot, spot);
  equal(back.closed, false);
  equal(back.closedAt, closed.closedAt);
  deepStrictEqual(back.then, open.then);
  equal(back.now.missRate, 1);
  const [again] = spots([...reversed, ...batch(128)]);
  equal(again.closedAt, 160 * 60_000);
  equal(again.closed, true);
});

test("ISC-159: both measures have to recover, including below the opening threshold", () => {
  for (const partial of [{ slowdown: 1.1 }, { missRate: 0.1 }]) {
    const [item] = spots([
      ...batch(0, [start]),
      ...batch(32, [{ spot, ...partial }]),
    ]);
    deepStrictEqual(item.spot, spot);
    ok(
      item.now.speed < item.average.speed ||
        item.now.missRate > item.average.missRate,
    );
    equal(item.closed, false);
    equal(item.closedAt, null);
  }
});

test("ISC-159: the current lesson target comes before the closed history", () => {
  const next = { level: "letter", value: "k" } as const;
  const retyped = batch(
    32,
    [{ spot: next, slowdown: 2 }],
    "We gaze at the lake.",
  );
  const result = spots([...batch(0, [start]), ...retyped]);
  deepStrictEqual(
    result.map(({ spot, closed }) => [spot, closed]),
    [
      [next, false],
      [spot, true],
    ],
  );
});
