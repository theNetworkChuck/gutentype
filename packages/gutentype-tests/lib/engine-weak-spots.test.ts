import { deepStrictEqual, equal, ok } from "node:assert/strict";
import { test } from "node:test";
import { loadBook, Pack } from "@gutentype/content";
import {
  makeTypist,
  type Spot,
  spotId,
  spotName,
  spots,
  type TypedVerse,
  type Weakness,
} from "@gutentype/engine";

const plants = [
  { level: "letter", value: "v" },
  { level: "word", value: "the" },
  { level: "pattern", value: "after-comma" },
  { level: "symbol", value: "?" },
] as const;

async function read(pack: Pack, targets: readonly Spot[]) {
  const { chapters } = await loadBook(pack, "john");
  const typist = makeTypist({
    seed: 150,
    weaknesses: targets.map((spot) => ({ spot })),
  });
  const rows: TypedVerse[] = [];
  for (const [c, chapter] of chapters.entries()) {
    for (const [v, text] of chapter.entries()) {
      if (!text) continue;
      const ref = { pack: pack.id, book: "john", chapter: c + 1, verse: v + 1 };
      rows.push(typist.verse(ref, text, (rows.length + 1) * 120_000));
      if (rows.length === 256) return rows;
    }
  }
  return rows;
}

for (const pack of [Pack.BSB, Pack.KJV]) {
  test(`ISC-150: ${pack.id} finds exactly four planted spots despite shared keys`, async () => {
    const rows = await read(pack, plants);
    const list = spots(rows);
    deepStrictEqual(
      list.map(({ spot }) => spotId(spot)).sort(),
      plants.map(spotId).sort(),
    );
    for (const item of list) {
      equal(item.name, spotName(item.spot));
      equal(item.closed, false);
      equal(item.closedAt, null);
      ok(item.now.speed < item.average.speed);
      ok(item.then.samples >= 32 && item.now.samples >= 32);
    }
    deepStrictEqual(spots(await read(pack, [])), []);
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
    const list = spots(await read(Pack.BSB, [spot]));
    deepStrictEqual(
      list.map((item) => item.spot),
      [spot],
    );
  });
}

const ref = { pack: "bsb", book: "john", chapter: 1, verse: 1 };
const letter = (value: string): Spot => ({ level: "letter", value });

function repeated(weaknesses: Weakness[], text: string, count = 32) {
  const typist = makeTypist({ seed: 151, jitter: 0, missRate: 0, weaknesses });
  return Array.from({ length: count }, (_, i) =>
    typist.verse(ref, text, (i + 1) * 120_000),
  );
}

for (const [a, b] of [
  ["x", "z"],
  ["z", "x"],
]) {
  test(`ISC-151: slow ${a} ties missed ${b} within 0.05 and either can outrank the other`, () => {
    const rank = (slowdown: number) =>
      spots(
        repeated(
          [
            { spot: letter(a), slowdown },
            { spot: letter(b), missRate: 0.5 },
          ],
          "A fox ran past the hazel tree in the field and came back. ".repeat(
            12,
          ),
        ),
      );
    const list = rank(1.5);
    // Ties have the same stable order after swapping the two causes.
    deepStrictEqual(
      list.map(({ spot }) => spot.value),
      ["x", "z"],
    );
    const [slow, missed] = a === "x" ? list : [...list].reverse();
    equal(slow.now.missRate, 0);
    equal(missed.now.speed, 250);
    const delay = slow.average.speed / slow.now.speed - 1;
    const errors = missed.now.missRate - missed.average.missRate;
    ok(Math.abs(delay - errors) <= 0.05, `${delay} vs ${errors}`);
    equal(rank(1.35)[0].spot.value, b);
    equal(rank(1.7)[0].spot.value, a);
  });
}

const crowded =
  "The fox gave a lazy wink before he jumped past the big tree and stood beside the road. ";
for (const mode of ["slow", "missed"]) {
  test(`ISC-151: ${mode} keys cannot take all eight places, even when most severe`, () => {
    const one = mode === "slow" ? { slowdown: 2 } : { missRate: 1 };
    const other = mode === "slow" ? { missRate: 0.6 } : { slowdown: 1.6 };
    const dominant = [..."xvzkw"].map((value) => ({
      spot: letter(value),
      ...one,
    }));
    const single = spots(repeated(dominant, crowded));
    equal(single.length, 4);
    ok(
      single.every(
        ({ spot }) => spot.level === "letter" && "xvzkw".includes(spot.value),
      ),
    );
    const mixed = spots(
      repeated([...dominant, { spot: letter("j"), ...other }], crowded),
    );
    equal(mixed.length, 5);
    deepStrictEqual(mixed[4].spot, letter("j"));
  });
}

test("ISC-151: four of each kind can fill the list together", () => {
  const slow = [..."xvzk"].map((v) => ({ spot: letter(v), slowdown: 2 }));
  const missed = [..."jpyg"].map((v) => ({ spot: letter(v), missRate: 1 }));
  const list = spots(repeated([...slow, ...missed], crowded));
  deepStrictEqual(
    list.map(({ spot }) => spotId(spot)).sort(),
    [...slow, ...missed].map(({ spot }) => spotId(spot)).sort(),
  );
});

test("ISC-152: a long verse, two words, 31 readings and touch input are insufficient", () => {
  const word = { level: "word", value: "waiting" } as const;
  const rows = repeated([{ spot: word }], "We are waiting by the water. ");
  deepStrictEqual(spots(rows.slice(0, 2)), []);
  deepStrictEqual(
    spots(
      repeated([{ spot: word }], "We are waiting by the water. ".repeat(80), 1),
    ),
    [],
  );
  deepStrictEqual(
    spots([
      ...rows.slice(0, 31),
      ...rows.map((row) => ({ ...row, touch: true })),
    ]),
    [],
  );
  const list = spots(rows);
  deepStrictEqual(
    list.map(({ spot }) => spot),
    [word],
  );
  equal(list[0].now.samples, 32);
  equal(list[0].average.samples, 32 * rows[0].keys.length);
});
