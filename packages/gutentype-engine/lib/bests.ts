import { type FinishedChapter, type History, type Typing } from "./history.ts";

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

/** Null only for an empty history. */
export function bests(history: History): Bests | null {
  void history;
  return null;
}

/** `Typing.index` of each verse faster than every one before it, the first verse left out: the marks on the chart. */
export function newBests(history: History): readonly number[] {
  void history;
  return [];
}
