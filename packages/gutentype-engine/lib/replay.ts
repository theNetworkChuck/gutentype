import { makeStats, type Stats, type Step } from "@keybr/textinput";
import { type Keystroke, type TypedVerse } from "./record.ts";
import { cappedGap } from "./stop.ts";

/*
 * Two clocks run over a verse (ISC-196). On the capped clock a stop counts as 5 seconds: every speed and the limit on
 * pace are on it. The clock as typed says when a verse was begun, so the server can tell whether two overlap.
 */

/** Milliseconds from the first key to the last on the capped clock. */
export function cappedTime(keys: readonly Keystroke[]): number {
  let time = 0;
  for (let i = 1; i < keys.length; i++) time += cappedGap(keys[i].ms);
  return Math.round(time);
}

/** Milliseconds from the first key to the last as they went by, stops and all. */
export function timeAsTyped(keys: readonly Keystroke[]): number {
  let time = 0;
  for (let i = 1; i < keys.length; i++) time += keys[i].ms;
  return Math.round(time);
}

/**
 * Keybr's numbers for these steps on the capped clock. What a stop had over 5 seconds is taken off its step and every
 * later one, so steps without a stop give exactly Keybr's numbers.
 */
export function cappedStats(steps: readonly Step[]): Stats {
  let over = 0;
  return makeStats(
    steps.map((step, i) => {
      if (i > 0) {
        const gap = step.timeStamp - steps[i - 1].timeStamp;
        over += gap - cappedGap(gap);
      }
      return {
        ...step,
        timeStamp: step.timeStamp - over,
        timeToType: cappedGap(step.timeToType),
      };
    }),
  );
}

/** Rebuild the accepted steps. The first and last timestamps and every typo drive Read's row. */
function stepsOf(keys: readonly Keystroke[]): Step[] {
  let elapsed = 0;
  return keys.map(({ expected, ms, wrong }) => {
    elapsed += ms;
    return {
      timeStamp: elapsed,
      codePoint: expected.codePointAt(0)!,
      timeToType: ms,
      typo: wrong !== undefined,
    };
  });
}

/** The numbers of a finished verse: Read's row, the browser's score and the server's are all made from these. */
export function replay({ keys }: Pick<TypedVerse, "keys">): Stats {
  return cappedStats(stepsOf(keys));
}

/** The numbers a release before the stop rule works out. Only going back to one needs them. */
export function replayAsTyped({ keys }: Pick<TypedVerse, "keys">): Stats {
  return makeStats(stepsOf(keys));
}

export type VerseNumbers = {
  /** Milliseconds from the first key to the last, on the capped clock. */
  readonly time: number;
  /** Characters a minute. */
  readonly speed: number;
  /** 0..1 */
  readonly accuracy: number;
  readonly missed: number;
};

/** The numbers of `replay`, always equal to them, without Keybr's histogram: a history has 31,102 verses. */
export function verseNumbers({ keys }: Pick<TypedVerse, "keys">): VerseNumbers {
  const { length } = keys;
  if (length < 2) return { time: 0, speed: 0, accuracy: 0, missed: 0 };
  const time = cappedTime(keys);
  let missed = 0;
  for (const { wrong } of keys) if (wrong !== undefined) missed++;
  return {
    time,
    speed: time > 0 ? (length / (time / 1000)) * 60 : 0,
    accuracy: (length - missed) / length,
    missed,
  };
}
