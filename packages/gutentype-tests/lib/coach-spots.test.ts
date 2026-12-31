/*
 * ISC-188: a spot is judged against its own past or his own typing of its kind, never against his average key. And the
 * engine's half of ISC-191: with little typing it names no letter, word or pattern.
 */
import { deepStrictEqual, equal, match, ok } from "node:assert/strict";
import { test } from "node:test";
import { loadBook, Pack } from "@gutentype/content";
import {
  coachSpots,
  historyOf,
  makeTypist,
  type Spot,
  spotId,
  spotPlaces,
  spotSearch,
  type TypedVerse,
  typeHistory,
  verseNumbers,
  type Weakness,
} from "@gutentype/engine";
import { coachVerses } from "@gutentype/tools/lib/seed.ts";
import { LCG } from "@keybr/rand";

const until = Date.UTC(2026, 11, 30, 18);
const facts = { versesIn: () => 0, textOf: () => null };
const spotsOf = (records: readonly TypedVerse[]) =>
  coachSpots(historyOf([], records, facts));
const openIn = (records: readonly TypedVerse[]) =>
  spotsOf(records).filter(({ open }) => open);
const ids = (spots: readonly { readonly spot: Spot }[]) =>
  spots.map(({ spot }) => spotId(spot));

const verses = await coachVerses(530);
/**
 * One typist for all the verses, whose speed swings from verse to verse. The verses of `typeHistory` have seeds next to
 * each other, and those miss the same first key many verses in a row: a real change in the capitals, not a steady one.
 */
const typed = (weaknesses: readonly Weakness[], seed = 530, wpm = 90) => {
  const typist = makeTypist({ seed, wpm, missRate: 0.025, weaknesses });
  const swing = LCG(seed);
  return verses.map((verse, i): TypedVerse => {
    const slower = 0.8 + 0.4 * swing();
    const at = until - (verses.length - 1 - i) * 600_000;
    const { keys, ...row } = typist.verse(verse, verse.text, at);
    return { ...row, keys: keys.map((k) => ({ ...k, ms: k.ms * slower })) };
  });
};
/** Typing that changes at one verse, the same typist and the same swings otherwise. */
const changed = (
  before: readonly TypedVerse[],
  after: readonly TypedVerse[],
  at: number,
) => [...before.slice(0, at), ...after.slice(at)];

const capitals = { level: "symbol", value: "capitals" } as const;
const punctuation = { level: "symbol", value: "punctuation" } as const;
/** What Shift costs a person every time. */
const shift = [
  { spot: capitals, slowdown: 1.6 },
  { spot: punctuation, slowdown: 1.4 },
];

test("ISC-188: a steady extra time for Shift names no capital and no punctuation", () => {
  for (const seed of [530, 5300, 53_000]) {
    const records = typed(shift, seed);
    deepStrictEqual(ids(openIn(records)), []);
    // Nor on any day before, or it would show as closed: chance names a spot now and then, and Shift adds none to those.
    const about = (named: readonly string[]) =>
      named.filter((id) =>
        /^symbol:(capitals|punctuation|\p{Lu}|[!?:“”])$/u.test(id),
      );
    deepStrictEqual(
      about(ids(spotsOf(records))),
      about(ids(spotsOf(typed([], seed)))),
    );
  }
});

test("ISC-188: verses with fewer names than before make no small letter slow", () => {
  const ref = { pack: "bsb", book: "acts", chapter: 13, verse: 1 };
  const names = "Then Paul and Mark and John went with Luke and Saul by boat.";
  const none = "Then they went by boat and saw the land and all the sea too.";
  const typist = makeTypist({
    seed: 188,
    jitter: 0,
    missRate: 0,
    weaknesses: [{ spot: capitals, slowdown: 3 }],
  });
  const records = Array.from({ length: 128 }, (_, i) => {
    const row = typist.verse(ref, i < 80 ? names : none, (i + 1) * 60_000);
    // A little slower all over, as any week can be.
    const slower = i < 80 ? 1 : 1.02;
    return { ...row, keys: row.keys.map((k) => ({ ...k, ms: k.ms * slower })) };
  });
  deepStrictEqual(ids(spotsOf(records)), []);
});

test("ISC-188: Shift costs only some marks, and that names none of them", () => {
  const marks = [..."!?:;“”"].map((value) => ({
    spot: { level: "symbol", value } as const,
    slowdown: value === ";" ? 1.001 : 1.7,
  }));
  deepStrictEqual(
    ids(openIn(typed([{ spot: capitals, slowdown: 1.7 }, ...marks]))),
    [],
  );
});

test("ISC-188: capitals that slow down against their own past are named, with the reason", () => {
  const slowed = [{ spot: capitals, slowdown: 2.1 }, shift[1]];
  for (const seed of [530, 5300, 53_000]) {
    const records = changed(typed(shift, seed), typed(slowed, seed), 440);
    const [item, ...rest] = openIn(records);
    deepStrictEqual(rest, []);
    deepStrictEqual(item.spot, capitals);
    equal(item.name, "Capital letters");
    equal(item.against, "own-past");
    match(item.reason, /^slower .*than your own capitals were$/);
    ok(item.now.speed < item.was.speed * 0.85);
    // When each was measured.
    ok(item.was.from <= item.was.to && item.was.to < item.now.to);
    equal(item.now.to, records.at(-1)!.finishedAt);
  }
});

test("ISC-188: a faster or a slower typist all over is not a spot", () => {
  for (const wpm of [70, 110])
    deepStrictEqual(
      ids(openIn(changed(typed([]), typed([], 530, wpm), 440))),
      [],
    );
});

test("ISC-188: with no past yet a word is compared with his words of that length", async () => {
  const spot = { level: "word", value: "with" } as const;
  const early = verses.slice(0, 260);
  const records = typeHistory(early, {
    until,
    weaknesses: [{ spot, slowdown: 1.8 }],
  });
  const count = records.filter(
    ({ keys }) =>
      spotPlaces(keys.map(({ expected }) => expected).join(""), spot).length,
  ).length;
  ok(count >= 32, `${count}`);
  const [item, ...rest] = openIn(records);
  deepStrictEqual(rest, []);
  deepStrictEqual(item.spot, spot);
  equal(item.against, "own-kind");
  equal(item.reason, "slower than your other words of 4 letters");
  ok(item.now.speed < item.was.speed * 0.7);
});

test("ISC-188: it is still compared with its kind once it has a past as slow as now", () => {
  const spot = { level: "letter", value: "v" } as const;
  const [item, ...rest] = openIn(typed([{ spot, slowdown: 1.8 }]));
  deepStrictEqual(rest, []);
  deepStrictEqual(item.spot, spot);
  equal(item.against, "own-kind");
  match(item.reason, /^slower .*than your other letters$/);
});

for (const count of [1, 12]) {
  test(`ISC-191: with ${count} ${count === 1 ? "verse" : "verses"} nothing is named, and the verse with the most misses is known`, async () => {
    const records = typeHistory(await coachVerses(count), {
      until,
      missRate: 0.1,
      weaknesses: [{ spot: { level: "letter", value: "t" }, slowdown: 3 }],
    });
    const history = historyOf([], records, facts);
    deepStrictEqual(coachSpots(history), []);
    const missed = history.typings.map((typing) => typing.missed!);
    deepStrictEqual(
      missed,
      records.map((record) => verseNumbers(record).missed),
    );
    ok(Math.max(...missed) > 0);
  });
}

for (const pack of [Pack.BSB, Pack.KJV]) {
  test(`${pack.id}: a drill finds a listed spot in the verses it was typed in`, async () => {
    const { chapters } = await loadBook(pack, "acts");
    const ref = { pack: pack.id, book: "acts", chapter: 13 };
    const texts = chapters.flat().filter(Boolean);
    const spot = { level: "pattern", value: "after-comma" } as const;
    const steady = makeTypist({ seed: 1 });
    const slowed = makeTypist({
      seed: 1,
      weaknesses: [{ spot, slowdown: 2 }],
    });
    const records = texts
      .slice(0, 300)
      .map((text, i) =>
        (i < 200 ? steady : slowed).verse(
          { ...ref, verse: i + 1 },
          text,
          until - (300 - i) * 120_000,
        ),
      );
    const [item, ...rest] = openIn(records);
    deepStrictEqual(rest, []);
    match(item.reason, /^slower .*than your own keys after a comma were$/);
    ok(
      texts.slice(200, 300).some((text) => spotPlaces(text, item.spot).length),
    );
  });
}

test("ISC-207: spots worked out in parts are those worked out at once, and only once for the same records", () => {
  const weak = {
    spot: { level: "letter", value: "t" },
    slowdown: 1.8,
  } as const;
  const records = [...typed([]).slice(0, 300), ...typed([weak]).slice(300)];
  const spots = spotsOf(records);
  ok(spots.length > 0);
  const whole = JSON.stringify(spots);
  const again = records.map((record) => ({ ...record }));
  const search = spotSearch(historyOf([], again, facts));
  equal(search.found, null);
  let parts = 0;
  while (!search.work(0)) {
    parts++;
    equal(search.found, null);
  }
  ok(parts >= records.length - 1);
  equal(JSON.stringify(search.found), whole);
  // The page has read more: rows without a record, and the same records.
  const { finishedAt: ts, keys, touch, ...place } = again[0];
  const row = { ...place, verse: 999, speed: 300, accuracy: 1, ts: ts - 1 };
  equal(spotSearch(historyOf([row], again, facts)), search);
  // One verse more is another question.
  const more = [...again, { ...again[0], finishedAt: until + 1 }];
  equal(spotSearch(historyOf([], more, facts)).found, null);
});
