import {
  type FinishedChapter,
  finishedChapters,
  type History,
  type Typing,
} from "./history.ts";
import { type Pair, rolling } from "./trend.ts";

/** The fastest run of so many verses, one after the other as they were typed. */
export type BestRun = {
  /** Characters a minute. */
  readonly speed: number;
  readonly first: Typing;
  /** Its date is the run's. */
  readonly last: Typing;
};

export type Bests = {
  readonly verse: Typing;
  /** Null with fewer than 10 verses. */
  readonly ten: BestRun | null;
  /** Null with fewer than 100 verses. */
  readonly hundred: BestRun | null;
  /** Null before the first finished chapter. */
  readonly chapter: FinishedChapter | null;
  readonly clean: {
    /** Verses with no miss. */
    readonly verses: number;
    /** The most of them in a row, and the last verse of that run. */
    readonly longest: number;
    readonly last: Typing | null;
  };
};

/** The first of the fastest: one as fast later is no new best. */
const fastest = <T extends Pair>(all: readonly T[]): T | null =>
  all.reduce<T | null>(
    (best, one) => (best == null || one.speed > best.speed ? one : best),
    null,
  );

function bestRun(history: History, size: number): BestRun | null {
  const { typings } = history;
  const runs = rolling(history, size)
    .map(({ speed, accuracy }, end) => ({ speed, accuracy, end }))
    .slice(size - 1); // Shorter ones at the start are no run of that many.
  const best = fastest(runs);
  return (
    best && {
      speed: best.speed,
      first: typings[best.end + 1 - size],
      last: typings[best.end],
    }
  );
}

function cleanVerses(typings: readonly Typing[]): Bests["clean"] {
  let verses = 0;
  let run = 0;
  let longest = 0;
  let last: Typing | null = null;
  for (const typing of typings) {
    if (typing.accuracy < 1) {
      run = 0;
      continue;
    }
    verses++;
    run++;
    if (run > longest) {
      longest = run;
      last = typing;
    }
  }
  return { verses, longest, last };
}

/** Null only for an empty history. */
export function bests(history: History): Bests | null {
  const { typings } = history;
  const verse = fastest(typings);
  if (verse == null) return null;
  return {
    verse,
    ten: bestRun(history, 10),
    hundred: bestRun(history, 100),
    chapter: fastest(finishedChapters(history)),
    clean: cleanVerses(typings),
  };
}

/** `Typing.index` of each verse faster than every one before it, the first verse left out: the marks on the chart. */
export function newBests({ typings }: History): readonly number[] {
  const marks: number[] = [];
  let best = typings[0]?.speed;
  for (const { index, speed } of typings) {
    if (speed > best) {
      best = speed;
      marks.push(index);
    }
  }
  return marks;
}
