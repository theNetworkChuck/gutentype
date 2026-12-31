import { asShown } from "../goal.ts";
import { type Keystroke } from "../record.ts";
import {
  type DrillItem,
  type DrillNumbers,
  type VerseDrill,
  type WordDrill,
} from "./index.ts";
import { measure } from "./measure.ts";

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
  /** How it went in the drill so far. Null before a typing of it could be timed. */
  readonly drilled: DrillNumbers | null;
  /**
   * How many typings `drilled` is the mean of. A key typed right after a skipped one has no time of its own, so there
   * can be fewer of them than rounds.
   */
  readonly timed: number;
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
      timed: 0,
    })),
    at: items.length > 0 ? 0 : null,
    round: 1,
  };
}

/**
 * The phrase to type now was typed, one keystroke for each of its characters. Only a missed key inside the marked part
 * counts. The words come round in their order, without those that passed.
 */
export function typeWord(run: WordRun, keys: readonly Keystroke[]): WordRun {
  const { at, round } = run;
  if (at == null) return run;
  const { item, clean: before, drilled, timed } = run.words[at];
  const { text, mark } = item.phrase;
  if (keys.length !== [...text].length)
    throw new RangeError("Expected one keystroke for each character");
  const missed = keys.slice(...mark).some(({ wrong }) => wrong !== undefined);
  const clean = missed ? 0 : before + 1;
  const numbers = measure(keys, mark);
  const typed: WordState = {
    item,
    clean,
    passed: clean === cleanRuns,
    sentBack: missed,
    drilled: numbers == null ? drilled : include(drilled, numbers, timed + 1),
    timed: numbers == null ? timed : timed + 1,
  };
  const words = run.words.map((word, i) => (i === at ? typed : word));
  const later = words.findIndex(({ passed }, i) => i > at && !passed);
  if (later >= 0) return { words, at: later, round };
  const again = words.findIndex(({ passed }) => !passed);
  return again >= 0 && round < mostRounds
    ? { words, at: again, round: round + 1 }
    : { words, at: null, round };
}

/** The mean with one more typing, which makes it a mean of `count`. */
function include(
  mean: DrillNumbers | null,
  { speed, misses }: DrillNumbers,
  count: number,
): DrillNumbers {
  if (mean == null) return { speed, misses };
  return {
    speed: mean.speed + (speed - mean.speed) / count,
    misses: mean.misses + (misses - mean.misses) / count,
  };
}

/** Whether a verse drill's typing passes it. A speed is judged as the page shows it, to one decimal, as a mark is. */
export function passesVerse(
  drill: VerseDrill,
  { speed, misses }: DrillNumbers,
): boolean {
  return drill.kind === "clean"
    ? misses <= drill.mostMisses
    : asShown("speed", speed) >= asShown("speed", drill.leastSpeed);
}
