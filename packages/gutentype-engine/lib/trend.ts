import { type History, type Typing } from "./history.ts";

/** A pair of numbers in the engine's units: characters a minute, and 0..1. */
export type Pair = { readonly speed: number; readonly accuracy: number };

/** Some typing taken together. Each verse has equal weight. */
export type Stretch = Pair & {
  readonly verses: number;
  /** Days with typing in them, by the browser's calendar. */
  readonly days: number;
  /** Missed keys a verse. Null where a verse does not know its own. */
  readonly missed: number | null;
  /** When its first and last verse were finished. */
  readonly from: number;
  readonly to: number;
};

/** "same" also where the typing swings too much for the difference to mean anything. */
export type Way = "same" | "up" | "down";

export type Change = {
  /** Now minus before, in the unit of what is compared. */
  readonly by: number;
  /** The smallest change that would be named. */
  readonly least: number;
  readonly way: Way;
};

export type Comparison = {
  readonly now: Stretch;
  readonly before: Stretch;
  readonly speed: Change;
  readonly accuracy: Change;
};

/** A change is named only beyond this many standard errors of the difference (ISC-183). */
export const namedErrors = 2.5;

export type TrendStatus =
  | "started"
  | "flat"
  | "better"
  | "slipping"
  /** Speed up, accuracy down. */
  | "faster-more-misses"
  /** Speed down, accuracy up. */
  | "slower-fewer-misses";

/** The verdict since the first day (ISC-182, ISC-183): the latest 100 verses, or the latest half, against the rest. */
export type Trend = {
  readonly status: TrendStatus;
  /** Everything it rests on. */
  readonly all: Stretch;
  /** The latest run: with one verse, that verse. */
  readonly now: Stretch;
  /** Null exactly when the status is "started". */
  readonly compared: Comparison | null;
};

/** Today and the last 7 days, each against everything before it (ISC-185). */
export type Doing = {
  /** The latest day with typing in it. A page that says "today" checks `isToday` first. */
  readonly today: Stretch;
  readonly isToday: boolean;
  /** Null on a person's first day: that day is their usual. */
  readonly todayAgainst: Comparison | null;
  /** The 7 calendar days that end with that day. */
  readonly week: Stretch;
  readonly weekAgainst: Comparison | null;
  /** Everything before that day; on the first day, that day. */
  readonly usual: Stretch;
};

/** Null for no typing. */
export function stretch(typings: readonly Typing[]): Stretch | null {
  void typings;
  return null;
}

/** Some typing against what came before it. Null where one of the two is empty. */
export function compare(
  now: readonly Typing[],
  before: readonly Typing[],
): Comparison | null {
  void [now, before];
  return null;
}

/** Null only for an empty history. */
export function trend(history: History): Trend | null {
  void history;
  return null;
}

/** Null only for an empty history. */
export function doing(history: History, now = Date.now()): Doing | null {
  void [history, now];
  return null;
}

/** For each typing, the mean of the latest `size` up to it, itself included; fewer at the start. For the chart. */
export function rolling(history: History, size: number): readonly Pair[] {
  void [history, size];
  return [];
}
