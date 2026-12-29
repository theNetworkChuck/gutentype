import { type TypedVerse } from "./record.ts";
import { replay } from "./replay.ts";

export const scoreMinimum = 25;
export const scoreWindow = 100;

/** Read keys, or the server's own previously replayed statistics. Never client-supplied statistics. */
export type ScoreRow =
  | TypedVerse
  | (Pick<TypedVerse, "finishedAt" | "touch"> & {
      readonly speed: number;
      readonly accuracy: number;
    });

export type ScoreNumbers = {
  /** Characters per minute, as in Read. */
  readonly speed: number;
  /** Fraction correct, 0..1. */
  readonly accuracy: number;
  readonly score: number;
};

export type Score = {
  /** Across all packs and repeat typings, even beyond the scoring window. */
  readonly keyboardVerses: number;
  readonly remaining: number;
  readonly needsKeyboard: boolean;
} & (
  | ScoreNumbers
  | { readonly speed: null; readonly accuracy: null; readonly score: null }
);

export function scoreOf(speed: number, accuracy: number): number {
  return Math.round(10 * (speed / 5) * accuracy ** 3);
}

export function keyboardRows(rows: readonly ScoreRow[]): ScoreRow[] {
  return rows
    .filter((row) => !row.touch)
    .sort((a, b) => a.finishedAt - b.finishedAt);
}

/** As for Read summaries each verse has equal weight. Replay only the selected window. */
export function measure(rows: readonly ScoreRow[]): ScoreNumbers {
  let speed = 0;
  let accuracy = 0;
  for (const row of rows) {
    const stats = "keys" in row ? replay(row) : row;
    speed += stats.speed;
    accuracy += stats.accuracy;
  }
  speed /= rows.length;
  accuracy /= rows.length;
  return { speed, accuracy, score: scoreOf(speed, accuracy) };
}

export function score(rows: readonly ScoreRow[]): Score {
  const keyboard = keyboardRows(rows);
  const keyboardVerses = keyboard.length;
  const remaining = Math.max(0, scoreMinimum - keyboardVerses);
  const needsKeyboard = rows.length > 0 && keyboardVerses === 0;
  const numbers =
    remaining > 0
      ? { speed: null, accuracy: null, score: null }
      : measure(keyboard.slice(-scoreWindow));
  return { keyboardVerses, remaining, needsKeyboard, ...numbers };
}
