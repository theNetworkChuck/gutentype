import { plausiblePace } from "./pace.ts";
import { type TypedVerse } from "./record.ts";
import { replay } from "./replay.ts";

/** The keyboard verses a rank needs. The score itself shows from the first one (ISC-182). */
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
  /** Still to type before the server gives a rank. */
  readonly remaining: number;
  /** Everything so far was typed on a touch screen. */
  readonly needsKeyboard: boolean;
} &
  // From the first keyboard verse on. Only the rank waits for `remaining`.
  (
    | ScoreNumbers
    | { readonly speed: null; readonly accuracy: null; readonly score: null }
  );

export function scoreOf(speed: number, accuracy: number): number {
  return Math.round(10 * (speed / 5) * accuracy ** 3);
}

/** What counts: typed on a keyboard, at a pace the server takes. Its own statistics have passed that already. */
export function keyboardRows(rows: readonly ScoreRow[]): ScoreRow[] {
  return rows
    .filter((row) => !row.touch && (!("keys" in row) || plausiblePace(row)))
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
  const needsKeyboard = rows.length > 0 && rows.every((row) => row.touch);
  const numbers =
    keyboardVerses === 0
      ? { speed: null, accuracy: null, score: null }
      : measure(keyboard.slice(-scoreWindow));
  return { keyboardVerses, remaining, needsKeyboard, ...numbers };
}
