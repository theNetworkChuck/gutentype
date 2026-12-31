/* ISC-182 and ISC-183: a verdict from the first verse, that names a change only when the typing carries it. */
import { deepEqual, equal, ok } from "node:assert/strict";
import { test } from "node:test";
import {
  compare,
  doing,
  type History,
  historyCounts,
  historyOf,
  rolling,
  score,
  stretch,
  trend,
  type TrendStatus,
} from "@gutentype/engine";
import { coachSeed } from "@gutentype/tools/lib/seed.ts";
import { XorShift128Plus } from "@keybr/rand";
import { bible, madeRow } from "./coach-helpers.ts";

const start = new Date(2026, 10, 2, 9).getTime();
const day = 86_400_000;

type Run = {
  readonly verses: number;
  readonly wpm: number;
  /** One verse in so many is a stop at a few words a minute. */
  readonly stops?: number;
  readonly missRate?: number;
};

/** A person who swings 14 words a minute from verse to verse and misses keys one by one. */
function typed(seed: number, runs: readonly Run[]): History {
  const random = XorShift128Plus(seed);
  const rows = runs.flatMap(({ verses, wpm, stops, missRate = 0.025 }) =>
    Array.from({ length: verses }, () => {
      const swing =
        Math.sqrt(-2 * Math.log(1 - random())) *
        Math.cos(2 * Math.PI * random());
      const length = 60 + Math.floor(random() * 120);
      let missed = 0;
      for (let i = 0; i < length; i++) if (random() < missRate) missed++;
      const stopped = stops != null && random() < 1 / stops;
      const speed = stopped ? 2 : Math.max(20, wpm + 14 * swing);
      return [speed, 100 * (1 - missed / length)] as const;
    }),
  );
  return historyOf(
    rows.map(([wpm, right], i) =>
      madeRow(
        { pack: "bsb", book: "psalms", chapter: 1 + i, verse: 1 },
        start + Math.floor(i / 30) * day + (i % 30) * 30_000,
        wpm,
        right,
      ),
    ),
    [],
    bible,
  );
}

const count = (runs: readonly Run[], wanted: TrendStatus) => {
  let found = 0;
  for (let seed = 1; seed <= 1000; seed++)
    if (trend(typed(seed, runs))!.status === wanted) found++;
  return found;
};

test("of 1,000 flat histories at most 50 are called anything but flat, at any length and with stops in them", () => {
  for (const verses of [2, 5, 12, 40, 200, 530]) {
    const flat = count([{ verses, wpm: 90 }], "flat");
    ok(flat >= 950, `${verses} verses: ${flat} of 1000 flat`);
  }
  const flat = count([{ verses: 530, wpm: 90, stops: 100 }], "flat");
  ok(flat >= 950, `with stops: ${flat} of 1000 flat`);
});

test("7 words a minute between two runs of 100 verses is found at least 8 times in 10, each way", () => {
  const gain = count(
    [
      { verses: 100, wpm: 90 },
      { verses: 100, wpm: 97 },
    ],
    "better",
  );
  ok(gain >= 800, `better: ${gain} of 1000`);
  const loss = count(
    [
      { verses: 100, wpm: 90 },
      { verses: 100, wpm: 83 },
    ],
    "slipping",
  );
  ok(loss >= 800, `slipping: ${loss} of 1000`);
});

test("speed and accuracy are tested one by one, and each way they can part has its own word", () => {
  const status = (wpm: number, missRate: number) =>
    trend(
      typed(183, [
        { verses: 200, wpm: 90, missRate: 0.03 },
        { verses: 100, wpm, missRate },
      ]),
    )!.status;
  equal(status(90, 0.03), "flat");
  equal(status(110, 0.03), "better");
  equal(status(90, 0.01), "better");
  equal(status(90, 0.06), "slipping");
  equal(status(110, 0.06), "faster-more-misses");
  equal(status(70, 0.01), "slower-fewer-misses");
});

test("the smallest change that would show comes from the person's own swing", () => {
  const { compared } = trend(typed(7, [{ verses: 530, wpm: 90 }]))!;
  equal(compared!.now.verses, 100);
  equal(compared!.before.verses, 430);
  const least = compared!.speed.least / 5;
  const expected = 2.5 * 14 * Math.sqrt(1 / 100 + 1 / 430);
  ok(Math.abs(least - expected) < 0.5, `${least} against ${expected}`);
  ok(Number.isFinite(compared!.accuracy.least));
});

test("ISC-182: 1, 12, 99 and 530 verses each have speed, accuracy, score and a verdict with what it rests on", async () => {
  equal(trend(historyOf([], [], bible)), null);
  equal(doing(historyOf([], [], bible)), null);
  const now = new Date(2026, 11, 30, 18).getTime();
  const seen = [];
  for (const verses of historyCounts.filter((n) => n !== 87 && n < 1000)) {
    const { read, records } = await coachSeed(verses, now);
    const history = historyOf(read, records, bible);
    const { status, all, now: latest, compared } = trend(history)!;
    ok(latest.speed > 0 && latest.accuracy > 0);
    ok(score(history.typings).score! > 0);
    equal(status === "started", compared == null);
    if (compared != null)
      ok(compared.speed.least > 0 && Number.isFinite(compared.speed.least));
    seen.push([verses, status, all.verses, all.days, latest.verses]);
  }
  deepEqual(seen, [
    [1, "started", 1, 1, 1],
    [12, "flat", 12, 1, 6],
    [99, "flat", 99, 4, 49],
    [530, "flat", 530, 18, 100],
  ]);
});

test("today and the last 7 days stand against everything before them, by the browser's calendar", () => {
  const at = (date: number, hour: number) =>
    new Date(2026, 11, date, hour).getTime();
  const times = [
    at(1, 9),
    at(23, 23),
    at(24, 0),
    at(29, 23),
    at(30, 0),
    at(30, 9),
  ];
  const rows = times.map((ts, i) =>
    madeRow(
      { pack: "bsb", book: "john", chapter: 1, verse: i + 1 },
      ts,
      80 + i,
      98,
    ),
  );
  const history = historyOf(rows, [], bible);
  const now = doing(history, at(30, 23))!;
  equal(now.isToday, true);
  equal(now.today.verses, 2);
  equal(now.todayAgainst!.before.verses, 4);
  equal(now.usual.verses, 4);
  equal(now.week.verses, 4);
  equal(now.week.days, 3);
  equal(now.weekAgainst!.before.verses, 2);
  equal(now.week.from, at(24, 0));
  equal(now.week.to, at(30, 9));
  equal(doing(history, at(31, 9))!.isToday, false);

  const first = doing(historyOf(rows.slice(4), [], bible), at(30, 23))!;
  equal(first.todayAgainst, null);
  equal(first.weekAgainst, null);
  equal(first.usual, first.today);
});

test("a run knows its missed keys only where every verse does", () => {
  const row = (verse: number, right: number) =>
    madeRow({ pack: "bsb", book: "john", chapter: 1, verse }, verse, 80, right);
  const facts = {
    ...bible,
    textOf: ({ verse }: { verse: number }) =>
      verse < 3 ? "x".repeat(100) : null,
  };
  const { typings } = historyOf(
    [row(1, 99), row(2, 96), row(3, 98)],
    [],
    facts,
  );
  equal(stretch(typings.slice(0, 2))!.missed, 2.5);
  equal(stretch(typings)!.missed, null);
  equal(stretch([]), null);
  equal(compare(typings, []), null);
});

test("the lines of the chart end where the score's own numbers are", () => {
  const history = typed(3, [{ verses: 230, wpm: 90 }]);
  const lines = rolling(history, 100);
  equal(lines.length, 230);
  const { speed, accuracy } = score(history.typings);
  deepEqual(lines.at(-1), { speed, accuracy });
  equal(lines[0].speed, history.typings[0].speed);
  const ten = stretch(history.typings.slice(41, 51))!;
  deepEqual(rolling(history, 10)[50], {
    speed: ten.speed,
    accuracy: ten.accuracy,
  });
});
