import { makeStats, type Stats } from "@keybr/textinput";
import { type TypedVerse } from "./record.ts";

/** Rebuild the accepted steps. The first and last timestamps and every typo drive Read's row. */
export function replay({ keys }: Pick<TypedVerse, "keys">): Stats {
  let elapsed = 0;
  return makeStats(
    keys.map(({ expected, ms, wrong }) => {
      elapsed += ms;
      return {
        timeStamp: elapsed,
        codePoint: expected.codePointAt(0)!,
        timeToType: ms,
        typo: wrong !== undefined,
      };
    }),
  );
}

export type VerseNumbers = {
  /** Milliseconds from the first key to the last. */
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
  let time = 0;
  let missed = 0;
  for (let i = 0; i < length; i++) {
    const { ms, wrong } = keys[i];
    if (i > 0) time += ms;
    if (wrong !== undefined) missed++;
  }
  time = Math.round(time);
  return {
    time,
    speed: time > 0 ? (length / (time / 1000)) * 60 : 0,
    accuracy: (length - missed) / length,
    missed,
  };
}
