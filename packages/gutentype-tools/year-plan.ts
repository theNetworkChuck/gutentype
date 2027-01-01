#!/usr/bin/env bun
/*
 * Writes the reading order of Bible in a Year, `packages/gutentype-challenge/lib/year/plan.json`:
 *
 *   bun packages/gutentype-tools/year-plan.ts
 *
 * 365 days, each with some of the Old Testament and some of the New, both straight through. The New Testament has 260
 * chapters, so its longest ones are cut in two, at the end of a sentence; so is Psalm 119, in eight. The Old Testament
 * keeps its chapters whole and is shared out so that the days take about as long as each other to type. The BSB's
 * letters are what is counted; the KJV has the same verses.
 *
 * A part is [book, first chapter, first verse, last chapter, last verse].
 */
import { readFileSync, writeFileSync } from "node:fs";

const root = `${import.meta.dirname}/..`;
const pack = JSON.parse(
  readFileSync(`${root}/gutentype-content/lib/packs/bsb/pack.json`, "utf8"),
);
const daysInYear = 365;

type Unit = {
  readonly book: string;
  readonly chapter: number;
  readonly from: number;
  readonly to: number;
  readonly size: number;
};

function unitsOf(books: readonly { id: string }[]): Unit[] {
  return books.flatMap(({ id }) => {
    const { chapters } = JSON.parse(
      readFileSync(
        `${root}/gutentype-content/lib/packs/bsb/books/${id}.json`,
        "utf8",
      ),
    ) as { chapters: string[][] };
    return chapters.map((verses, c) => ({
      book: id,
      chapter: c + 1,
      from: 1,
      to: verses.length,
      size: verses.join("").length,
      verses,
    }));
  });
}

/** Cuts a chapter near the middle, after a verse that ends a sentence. */
function halves(unit: Unit & { verses?: string[] }): Unit[] {
  const verses = unit.verses!;
  let best = 0;
  let bestCost = Infinity;
  let sum = 0;
  for (let i = 0; i < verses.length - 1; i++) {
    sum += verses[i].length;
    const ends = /[.!?][”’)]*$/.test(verses[i].trim());
    const cost = Math.abs(sum / unit.size - 0.5) + (ends ? 0 : 0.5);
    if (cost < bestCost) {
      bestCost = cost;
      best = i + 1;
    }
  }
  const part = (a: number, b: number) => {
    const cut = verses.slice(a, b);
    return {
      ...unit,
      from: unit.from + a,
      to: unit.from + b - 1,
      size: cut.join("").length,
      verses: cut,
    };
  };
  return [part(0, best), part(best, verses.length)];
}

const old = unitsOf(pack.books.slice(0, 39)).flatMap((unit) =>
  unit.book === "psalms" && unit.chapter === 119
    ? halves(unit).flatMap(halves).flatMap(halves)
    : [unit],
);

let fresh = unitsOf(pack.books.slice(39));
while (fresh.length < daysInYear) {
  const longest = fresh.reduce((a, b) => (b.size > a.size ? b : a));
  fresh = fresh.flatMap((unit) => (unit === longest ? halves(unit) : [unit]));
}

// The cheapest way to share the Old Testament out: the sum over the days of (size - target) squared.
const total = [...old, ...fresh].reduce((n, { size }) => n + size, 0);
const target = total / daysInYear;
const before = [0];
for (const { size } of old) before.push(before.at(-1)! + size);
const n = old.length;
let cost = new Float64Array(n + 1).fill(Infinity);
cost[0] = 0;
const from: Int32Array[] = [];
for (let day = 0; day < daysInYear; day++) {
  const next = new Float64Array(n + 1).fill(Infinity);
  const back = new Int32Array(n + 1);
  for (let j = day + 1; j <= n; j++) {
    for (let i = Math.max(day, j - 14); i < j; i++) {
      const off = before[j] - before[i] + fresh[day].size - target;
      const c = cost[i] + off * off;
      if (c < next[j]) {
        next[j] = c;
        back[j] = i;
      }
    }
  }
  from.push(back);
  cost = next;
}
const ends = [n];
for (let day = daysInYear - 1; day >= 0; day--) {
  ends.unshift(from[day][ends[0]]);
}

/** One part for each book, from its first verse of the day to its last. */
function partsOf(units: readonly Unit[]) {
  const parts: [string, number, number, number, number][] = [];
  for (const { book, chapter, from, to } of units) {
    const last = parts.at(-1);
    if (last?.[0] === book) {
      last[3] = chapter;
      last[4] = to;
    } else {
      parts.push([book, chapter, from, chapter, to]);
    }
  }
  return parts;
}

const plan = fresh.map((unit, day) => [
  ...partsOf(old.slice(ends[day], ends[day + 1])),
  ...partsOf([unit]),
]);
writeFileSync(
  `${root}/gutentype-challenge/lib/year/plan.json`,
  `[\n${plan.map((day) => `  ${JSON.stringify(day)}`).join(",\n")}\n]\n`,
);

const sizes = fresh.map(
  ({ size }, day) => before[ends[day + 1]] - before[ends[day]] + size,
);
console.log(
  `${plan.length} days; the longest is ${(Math.max(...sizes) / target).toFixed(2)} of the average, the shortest ${(Math.min(...sizes) / target).toFixed(2)}`,
);
