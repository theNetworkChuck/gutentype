/* ISC-159: a spot's whole life, whatever order its records come in: listed, closed, back, closed again. */
import { deepStrictEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import {
  coachSpots,
  historyOf,
  makeTypist,
  type TypedVerse,
  type Weakness,
} from "@gutentype/engine";

const spotsOf = (records: readonly TypedVerse[]) =>
  coachSpots(historyOf([], records, { versesIn: () => 0, textOf: () => null }));
const ref = { pack: "bsb", book: "john", chapter: 1, verse: 1 };
const spot = { level: "letter", value: "z" } as const;

function batch(offset: number, weaknesses: Weakness[] = []) {
  const typist = makeTypist({
    seed: 159,
    jitter: 0,
    missRate: 0,
    wpm: 60,
    weaknesses,
  });
  return Array.from({ length: 32 }, (_, i) =>
    typist.verse(ref, "We gaze at the trees.", (offset + i + 1) * 60_000),
  );
}

test("ISC-159: it reopens on a slip, against the past it had before it was ever listed", () => {
  const listed = [
    ...batch(0),
    ...batch(32),
    ...batch(64, [{ spot, slowdown: 2, missRate: 1 }]),
  ];
  const fixed = [...listed, ...batch(96)];
  const slip = batch(128, [{ spot, missRate: 1 }]);
  const [open] = spotsOf(listed);
  const [closed] = spotsOf(fixed);
  equal(open.open, true);
  equal(closed.open, false);
  deepStrictEqual(
    spotsOf([...fixed, ...slip.map((row) => ({ ...row, touch: true }))]),
    [closed],
  );
  const reversed = Object.freeze([...fixed, ...slip].reverse());
  const [back] = spotsOf(reversed);
  deepStrictEqual(back.spot, spot);
  equal(back.open, true);
  equal(back.closedAt, closed.closedAt);
  equal(back.now.missRate, 1);
  equal(back.reason, "missed more often than your own “z” was");
  const [again] = spotsOf([...reversed, ...batch(160)]);
  equal(again.open, false);
  equal(again.closedAt! > slip.at(-1)!.finishedAt, true);
});
