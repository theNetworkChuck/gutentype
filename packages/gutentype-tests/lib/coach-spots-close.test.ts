/*
 * ISC-190: a spot leaves the list when it is back at its own past level, or its kind's, over the window of 32 readings.
 * It is shown closed with its was and its now, and it returns if it slips.
 */
import { deepStrictEqual, equal, ok } from "node:assert/strict";
import { test } from "node:test";
import {
  coachSpots,
  historyOf,
  makeTypist,
  spotId,
  type TypedVerse,
  typeHistory,
  type Weakness,
} from "@gutentype/engine";
import { coachVerses } from "@gutentype/tools/lib/seed.ts";

const until = Date.UTC(2026, 11, 30, 18);
const facts = { versesIn: () => 0, textOf: () => null };
const spotsOf = (records: readonly TypedVerse[]) =>
  coachSpots(historyOf([], records, facts));

test("ISC-190: planted, recovered and planted again in Read typing: listed, closed inside the window, back", async () => {
  const spot = { level: "word", value: "the" } as const;
  const verses = await coachVerses(530);
  for (const seed of [530, 5300, 53_000]) {
    const steady = typeHistory(verses, { until, seed });
    const slow = typeHistory(verses, {
      until,
      seed,
      weaknesses: [{ spot, slowdown: 1.8 }],
    });
    const planted = 200;
    const recovered = 300;
    const slipped = 420;
    const records = steady.map((record, i) =>
      (i >= planted && i < recovered) || i >= slipped ? slow[i] : record,
    );
    const at = (count: number) =>
      spotsOf(records.slice(0, count)).filter(
        (item) => spotId(item.spot) === spotId(spot),
      );
    deepStrictEqual(at(planted), []);
    const [open] = at(recovered);
    equal(open.open, true);
    equal(open.closedAt, null);
    equal(open.reason, "slower than your own “the” was");

    // A window is 32 typings with the word in them. It has closed by the time a window and a half has gone by.
    const holds = ({ keys }: TypedVerse) =>
      /\bthe\b/i.test(keys.map(({ expected }) => expected).join(""));
    let end = recovered;
    for (let n = 0; n < 48; end++) if (holds(records[end])) n++;
    ok(end < slipped);
    const [closed] = at(end);
    equal(closed.open, false);
    ok(closed.closedAt! > records[recovered].finishedAt);
    ok(closed.closedAt! <= records[end - 1].finishedAt);
    equal(closed.reason, "back where your own “the” was");
    ok(closed.now.speed > closed.was.speed * 1.4);
    ok(closed.was.to < closed.now.from);

    const [back] = at(records.length);
    equal(back.open, true);
    equal(back.closedAt, at(slipped)[0].closedAt);
    ok(back.now.speed < back.was.speed * 0.7);
  }
});

const ref = { pack: "bsb", book: "john", chapter: 1, verse: 1 };
const spot = { level: "letter", value: "z" } as const;

/** Thirty-two readings, a minute apart, by a typist whose every key takes the same time. */
function batch(
  offset: number,
  weaknesses: Weakness[] = [],
  text = "We gaze at the trees.",
) {
  const typist = makeTypist({
    seed: 190,
    jitter: 0,
    missRate: 0,
    wpm: 60,
    weaknesses,
  });
  return Array.from({ length: 32 }, (_, i) =>
    typist.verse(ref, text, (offset + i + 1) * 60_000),
  );
}
const start = { spot, slowdown: 2, missRate: 1 };
const steady = [...batch(0), ...batch(32)];

test("ISC-190: it closes when the window is full of good readings but for one at most, and typing without it changes nothing", () => {
  const listed = [...steady, ...batch(64, [start])];
  const [open] = spotsOf(listed);
  deepStrictEqual(open.spot, spot);
  equal(open.open, true);
  deepStrictEqual(open.was, {
    speed: 300,
    missRate: 0,
    // What had left the window by the reading that listed it. None from while it was listed is added.
    samples: 52,
    from: 60_000,
    to: 52 * 60_000,
  });
  deepStrictEqual(open.now, {
    speed: 150,
    missRate: 1,
    samples: 32,
    from: 65 * 60_000,
    to: 96 * 60_000,
  });
  const absent = batch(96, [], "We look at the trees.");
  const [still] = spotsOf([...listed, ...absent]);
  deepStrictEqual({ ...still, cost: null }, { ...open, cost: null });

  const recovered = batch(128);
  const almost = [...listed, ...absent, ...recovered.slice(0, -2)];
  equal(spotsOf(almost)[0].open, true);
  const [closed] = spotsOf([...almost, ...recovered.slice(-2)]);
  equal(closed.open, false);
  equal(closed.closedAt, recovered.at(-2)!.finishedAt);
  // Its was is how it was on the list, so that the page can show what has changed.
  equal(closed.was.speed < 300 && closed.was.missRate > 0, true);
  equal(closed.now.speed, 300);
  equal(closed.now.missRate, 0);
});

test("ISC-190: both its speed and its misses have to come back", () => {
  for (const partial of [{ slowdown: 1.1 }, { missRate: 0.2 }]) {
    const [item] = spotsOf([
      ...steady,
      ...batch(64, [start]),
      ...batch(96, [{ spot, ...partial }]),
      ...batch(128, [{ spot, ...partial }]),
    ]);
    deepStrictEqual(item.spot, spot);
    equal(item.closedAt, null);
  }
});

test("ISC-190: a spot that never had a better past closes at its kind's level", () => {
  const text = "We gaze at the trees, and we rest by the road.";
  const planted = [{ spot, slowdown: 2 }];
  const slow = [batch(0, planted, text), batch(32, planted, text)].flat();
  const [open] = spotsOf([...slow, ...batch(64, planted, text)]);
  equal(open.open, true);
  equal(open.against, "own-kind");
  const [closed] = spotsOf([...slow, ...batch(64, [], text)]);
  equal(closed.open, false);
  equal(closed.reason, "back level with your other letters");
});

test("ISC-190: what is on the list comes before what has closed", () => {
  const next = { level: "letter", value: "k" } as const;
  const text = "We gaze at the lake.";
  const records = [
    ...[batch(0, [], text), batch(32, [], text)].flat(),
    ...batch(64, [start], text),
    ...batch(96, [], text),
    ...batch(128, [{ spot: next, slowdown: 2 }], text),
  ];
  const found = spotsOf(records.toReversed()); // The history puts them in order.
  deepStrictEqual(
    found.map((item) => [item.spot, item.open]),
    [
      [next, true],
      [spot, false],
    ],
  );
});
