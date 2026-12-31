import { type Keystroke } from "../record.ts";
import {
  type DrillItem,
  type DrillNumbers,
  type VerseDrill,
  type WordDrill,
} from "./index.ts";

/** A word passes when it was typed clean so many times in a row. */
export const cleanRuns = 3;
/** After so many rounds, a word that has not passed is left as not passed today. */
export const mostRounds = 12;

export type WordState = {
  readonly item: DrillItem;
  /** Clean typings in a row, 0 to `cleanRuns`. */
  readonly clean: number;
  readonly passed: boolean;
  /** Its count went back to 0 the last time it was typed. */
  readonly sentBack: boolean;
  /** How it went in the drill so far. Null before it was typed. */
  readonly drilled: DrillNumbers | null;
};

/** A drill of words while it is typed. A new object for each phrase typed; nothing in it changes. */
export type WordRun = {
  readonly words: readonly WordState[];
  /** Which of them to type now. Null: the drill is over. */
  readonly at: number | null;
  /** The round it is in, from 1 to `mostRounds`. */
  readonly round: number;
};

export function startWords({ items }: WordDrill): WordRun {
  return {
    words: items.map((item) => ({
      item,
      clean: 0,
      passed: false,
      sentBack: false,
      drilled: null,
    })),
    at: items.length > 0 ? 0 : null,
    round: 1,
  };
}

/** The phrase to type now was typed, one keystroke for each of its characters. */
export function typeWord(run: WordRun, keys: readonly Keystroke[]): WordRun {
  void keys;
  return run;
}

/** Whether a verse drill's typing passes it. */
export function passesVerse(
  drill: VerseDrill,
  { speed, misses }: DrillNumbers,
): boolean {
  void [drill, speed, misses];
  return false;
}
