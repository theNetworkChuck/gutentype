/*
 * ISC-189: what a spot and a word cost in a chapter, the dearest first and five at most, and a stop is never a slow key.
 */
import { deepStrictEqual, equal, ok } from "node:assert/strict";
import { test } from "node:test";
import {
  coachSpots,
  costlyWords,
  historyOf,
  makeTypist,
  type Spot,
  spotId,
  spotPlaces,
  spotsListed,
  type TypedVerse,
  typeHistory,
  typingsIn,
  type Weakness,
} from "@gutentype/engine";
import { coachVerses } from "@gutentype/tools/lib/seed.ts";

const until = Date.UTC(2026, 11, 30, 18);
const facts = { versesIn: () => 0, textOf: () => null };
const historyFrom = (records: readonly TypedVerse[]) =>
  historyOf([], records, facts);
const openIn = (records: readonly TypedVerse[]) =>
  coachSpots(historyFrom(records)).filter(({ open }) => open);
const textOf = ({ keys }: TypedVerse) =>
  keys.map(({ expected }) => expected).join("");
const letter = (value: string) => ({ level: "letter", value }) as const;

const verses = await coachVerses(530);
const acts13 = { pack: "bsb", book: "acts", chapter: 13 };
const steady = typeHistory(verses, { until });
const later = (weaknesses: readonly Weakness[], at = 400) => [
  ...steady.slice(0, at),
  ...typeHistory(verses, { until, weaknesses }).slice(at),
];
/** A missed key takes the time to see it, go back and type it again. The made-up typist has no such time by itself. */
const putRight = (records: readonly TypedVerse[], ms: number): TypedVerse[] =>
  records.map((record) => ({
    ...record,
    keys: record.keys.map((key, i) =>
      key.wrong === undefined || i === 0 ? key : { ...key, ms: key.ms + ms },
    ),
  }));
const placesIn = (records: readonly TypedVerse[], spot: Spot) =>
  records.reduce((n, row) => n + spotPlaces(textOf(row), spot).length, 0);

test("ISC-189: a spot's cost is its extra time at each place, as often as it comes in 40 verses", () => {
  const spot = letter("h");
  const records = later([{ spot, slowdown: 1.6 }]);
  const [item] = openIn(records);
  deepStrictEqual(item.spot, spot);
  const inChapter = (placesIn(records, spot) / records.length) * 40;
  const extra = 60_000 / item.now.speed - 60_000 / item.was.speed;
  // The first key of a verse has no time.
  ok(Math.abs(item.cost.ms / (inChapter * extra) - 1) < 0.03);
  const misses = inChapter * (item.now.missRate - item.was.missRate);
  ok(Math.abs(item.cost.misses - Math.max(0, misses)) < 1e-6);
});

test("ISC-189: a missed key costs the time it took to put right", () => {
  const spot = letter("h");
  const miss = [{ spot, missRate: 0.2 }];
  const [quick] = openIn(putRight(later(miss), 200));
  const [slow] = openIn(putRight(later(miss), 800));
  for (const item of [quick, slow]) {
    deepStrictEqual(item.spot, spot);
    ok(item.cost.misses > 1);
    equal(item.reason, "slower and missed more often than your own “h” was");
  }
  equal(quick.cost.misses, slow.cost.misses);
  const each = (slow.cost.ms - quick.cost.ms) / slow.cost.misses;
  ok(Math.abs(each - 600) < 30, `${each}`);
});

test("ISC-189: the list goes by cost, whether it is slow keys or missed ones, and holds five", () => {
  const weaknesses = [
    { spot: letter("t"), slowdown: 1.6 },
    { spot: letter("h"), missRate: 0.2 },
    { spot: letter("d"), slowdown: 1.8 },
    { spot: letter("m"), missRate: 0.3 },
    { spot: letter("w"), slowdown: 2 },
    { spot: letter("f"), slowdown: 2 },
    { spot: letter("b"), slowdown: 2 },
  ];
  const list = openIn(putRight(later(weaknesses), 400));
  equal(spotsListed, 5);
  equal(list.length, 5);
  const costs = list.map(({ cost }) => cost.ms);
  deepStrictEqual(
    costs,
    costs.toSorted((a, b) => b - a),
  );
  const planted = weaknesses.map(({ spot }) => spotId(spot));
  ok(list.every(({ spot }) => planted.includes(spotId(spot))));
  for (const { cost, was, now, reason } of list) {
    ok(cost.ms >= 500 || cost.misses >= 1);
    ok(was.speed > 0 && now.speed > 0 && was.from > 0 && now.from > 0);
    ok(reason.includes("than your own"));
  }
  const kinds = list.map(({ spot }) =>
    "tdwfb".includes(spot.value) ? "slow" : "missed",
  );
  equal(new Set(kinds).size, 2);
});

test("ISC-189: a spot that costs next to nothing in a chapter is not listed", () => {
  const typist = (weaknesses: Weakness[]) =>
    makeTypist({ seed: 1, jitter: 0, missRate: 0, weaknesses });
  const text = "We rest by the road, and they gaze at the trees and the sea.";
  const batch = (slowdown: number) =>
    Array.from({ length: 100 }, (_, i) =>
      (i < 64 ? typist([]) : typist([{ spot: letter("z"), slowdown }])).verse(
        { ...acts13, verse: 1 },
        text,
        (i + 1) * 60_000,
      ),
    );
  // 40 places in a chapter, each 240 ms by itself: 9.6 ms more is 0.4 seconds, 14.4 more is 0.6.
  deepStrictEqual(openIn(batch(1.04)), []);
  equal(openIn(batch(1.06)).length, 1);
});

/** The first key of each place takes so much longer. */
const waitBefore = (
  records: readonly TypedVerse[],
  spot: Spot,
  ms: number,
  from = 400,
): TypedVerse[] =>
  records.map((record, n) => {
    if (n < from) return record;
    const starts = new Set(
      spotPlaces(textOf(record), spot).map(([start]) => start),
    );
    const keys = record.keys.map((key, i) =>
      i > 0 && starts.has(i) ? { ...key, ms: key.ms + ms } : key,
    );
    return { ...record, keys };
  });

test("ISC-189: a 60 second pause before the names no spot and no costly word, and a shorter one names both", () => {
  const spot = { level: "word", value: "the" } as const;
  // One pause a verse, so that the verse's own pace is one the server takes.
  const paused = historyFrom(waitBefore(steady, spot, 60_000));
  equal(paused.leftOut.refused, 0);
  deepStrictEqual(
    coachSpots(paused).filter(({ open }) => open),
    [],
  );
  const words = (records: readonly TypedVerse[]) => {
    const history = historyFrom(records);
    return costlyWords(typingsIn(history, acts13), history).map(
      ({ word, lost }) => [word, lost],
    );
  };
  ok(!words(waitBefore(steady, spot, 60_000)).some(([word]) => word === "the"));
  const slow = waitBefore(steady, spot, 900);
  equal(words(slow)[0][0], "the");
  deepStrictEqual(
    openIn(slow).map((item) => item.spot),
    [spot],
  );
});

const text = "They walked slowly past the garden gate and rested there.";
const plain = { seed: 189, jitter: 0, missRate: 0, wpm: 60 };

test("ISC-189: a costly word says what it lost over his words of that length, inside its phrase", () => {
  const usual = Array.from({ length: 30 }, (_, i) =>
    makeTypist(plain).verse(
      { ...acts13, chapter: 12, verse: i + 1 },
      text,
      (i + 1) * 60_000,
    ),
  );
  const verse = "Then the friend walked home past the garden wall.";
  const typed = makeTypist(plain).verse({ ...acts13, verse: 1 }, verse, 3e6);
  const at = verse.indexOf("friend");
  // Two keys 300 ms late, one missed and put right in 700, and a stop that is not the word's doing.
  const late = new Map([
    [at + 1, 300],
    [at + 2, 300],
    [at + 3, 700],
    [at + 5, 60_000],
  ]);
  const keys = typed.keys.map((key, i) => ({
    ...key,
    ms: key.ms + (late.get(i) ?? 0),
    ...(i === at + 3 ? { wrong: "x" } : {}),
  }));
  const history = historyFrom([...usual, { ...typed, keys }]);
  const [item, ...rest] = costlyWords(typingsIn(history, acts13), history);
  deepStrictEqual(rest, []);
  equal(item.word, "friend");
  equal(item.lost, 1300);
  equal(item.misses, 1);
  equal(item.speed, (60_000 * 5) / (5 * 200 + 1300));
  deepStrictEqual(item.phrase, {
    text: "Then the friend walked home past",
    start: 0,
    mark: [9, 15],
  });
  deepStrictEqual([item.book, item.chapter, item.verse], ["acts", 13, 1]);
});

test("ISC-189: the five dearest words of a chapter, each once, from the latest typing of each verse", () => {
  const history = historyFrom(putRight(steady, 500));
  const chapter = typingsIn(history, acts13);
  equal(chapter.length, 52);
  const words = costlyWords(chapter, history);
  equal(words.length, 5);
  const lost = words.map((word) => word.lost);
  deepStrictEqual(
    lost,
    lost.toSorted((a, b) => b - a),
  );
  ok(lost.every((ms) => ms >= 300));
  equal(new Set(words.map(({ word }) => word.toLowerCase())).size, 5);
  for (const { verse, phrase, word } of words) {
    const { record } = chapter.find((typing) => typing.verse === verse)!;
    ok(textOf(record!).includes(phrase.text));
    equal(phrase.text.slice(...phrase.mark), word);
  }
  equal(costlyWords(chapter, history, 2).length, 2);

  // The same chapter typed again without a miss: what was dear the first time is gone.
  const clean = makeTypist({ ...plain, wpm: 90 });
  const again = historyFrom([
    ...putRight(steady, 500),
    ...verses
      .filter(({ chapter }) => chapter === 13)
      .map((verse, i) => clean.verse(verse, verse.text, until + i * 600_000)),
  ]);
  equal(typingsIn(again, acts13).length, 104);
  ok(
    costlyWords(typingsIn(again, acts13), again).every(
      ({ misses }) => misses === 0,
    ),
  );
});

test("a capital in a name is Shift, not a costly word", () => {
  const capitals = { level: "symbol", value: "capitals" } as const;
  const names = "Then Paul and Mark and John went with Luke and Saul by boat. ";
  const typist = makeTypist({
    ...plain,
    weaknesses: [{ spot: capitals, slowdown: 3 }],
  });
  const history = historyFrom(
    Array.from({ length: 10 }, (_, i) =>
      typist.verse({ ...acts13, verse: i + 1 }, names, (i + 1) * 60_000),
    ),
  );
  deepStrictEqual(costlyWords(history.typings, history), []);
});

test("without a record there is no costly word", () => {
  const row = { ...acts13, verse: 1, speed: 100, accuracy: 0.5, ts: 1 };
  const history = historyOf([row], [], facts);
  deepStrictEqual(costlyWords(history.typings, history), []);
  deepStrictEqual(coachSpots(history), []);
});
