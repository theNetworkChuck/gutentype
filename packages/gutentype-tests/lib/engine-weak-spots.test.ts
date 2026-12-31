/* ISC-150: exactly the planted spots are found, each under its own name, though they share keys with others. */
import { deepStrictEqual, equal, ok } from "node:assert/strict";
import { test } from "node:test";
import { loadBook, Pack } from "@gutentype/content";
import {
  coachSpots,
  historyOf,
  makeTypist,
  type Spot,
  spotId,
  spotName,
  type TypedVerse,
  type Weakness,
} from "@gutentype/engine";

const spotsOf = (records: readonly TypedVerse[]) =>
  coachSpots(historyOf([], records, { versesIn: () => 0, textOf: () => null }));
const openIn = (records: readonly TypedVerse[]) =>
  spotsOf(records).filter(({ open }) => open);

const plants = [
  { level: "letter", value: "v" },
  { level: "word", value: "the" },
  { level: "pattern", value: "after-comma" },
  { level: "symbol", value: "?" },
] as const;

/** John from its first verse: steady typing, and then the same typist with these spots. */
async function read(pack: Pack, targets: readonly Spot[], slowdown = 1.8) {
  const { chapters } = await loadBook(pack, "john");
  const steady = makeTypist({ seed: 150 });
  const weak = makeTypist({
    seed: 150,
    weaknesses: targets.map((spot) => ({ spot, slowdown, missRate: 0.18 })),
  });
  const rows: TypedVerse[] = [];
  for (const [c, chapter] of chapters.entries()) {
    for (const [v, text] of chapter.entries()) {
      if (!text) continue;
      const ref = { pack: pack.id, book: "john", chapter: c + 1, verse: v + 1 };
      const at = (rows.length + 1) * 120_000;
      rows.push((rows.length < 500 ? steady : weak).verse(ref, text, at));
      if (rows.length === 760) return rows;
    }
  }
  return rows;
}

for (const pack of [Pack.BSB, Pack.KJV]) {
  test(`ISC-150: ${pack.id} finds exactly four planted spots despite shared keys`, async () => {
    const list = openIn(await read(pack, plants));
    deepStrictEqual(
      list.map(({ spot }) => spotId(spot)).sort(),
      plants.map(spotId).sort(),
    );
    for (const item of list) {
      equal(item.name, spotName(item.spot));
      equal(item.closedAt, null);
      ok(item.now.speed < item.was.speed);
      ok(item.was.samples >= 32 && item.now.samples >= 32);
    }
  });
}

for (const spot of [
  { level: "pattern", value: "word-start" },
  { level: "pattern", value: "after-period" },
  { level: "pattern", value: "quote-marks" },
  { level: "pattern", value: "last-third" },
  { level: "symbol", value: "capitals" },
  { level: "symbol", value: "punctuation" },
] as const) {
  test(`ISC-150: one cause for shared keys in "${spotName(spot)}"`, async () => {
    const list = openIn(await read(Pack.BSB, [spot]));
    deepStrictEqual(
      list.map((item) => item.spot),
      [spot],
    );
  });
}

const ref = { pack: "bsb", book: "john", chapter: 1, verse: 1 };

test("ISC-152: a long verse, two words, 31 readings and touch input are insufficient", () => {
  const word = { level: "word", value: "waiting" } as const;
  const text = "We are waiting by the water, and they are resting there. ";
  const repeated = (weaknesses: Weakness[], from: number, times = 1) => {
    const typist = makeTypist({
      seed: 151,
      jitter: 0,
      missRate: 0,
      weaknesses,
    });
    return Array.from({ length: 32 }, (_, i) =>
      typist.verse(ref, text.repeat(times), (from + i + 1) * 120_000),
    );
  };
  const planted = [{ spot: word }];
  const rows = repeated(planted, 0);
  deepStrictEqual(spotsOf(rows.slice(0, 2)), []);
  deepStrictEqual(spotsOf(repeated(planted, 0, 80).slice(0, 1)), []);
  const touched = repeated(planted, 32).map((row) => ({ ...row, touch: true }));
  deepStrictEqual(spotsOf([...rows.slice(0, 31), ...touched]), []);
  const list = spotsOf(rows);
  deepStrictEqual(
    list.map(({ spot }) => spot),
    [word],
  );
  equal(list[0].now.samples, 32 * "waiting".length);
  equal(list[0].was.samples, 32 * "resting".length);
});
