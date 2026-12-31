import { type TypedVerse } from "./record.ts";
import { cappedTime, timeAsTyped } from "./replay.ts";
import { maxVerseWpm, minAverageKeyMs } from "./wire.ts";

/**
 * Whether a person can have typed this verse so fast. One that fails is not stored by the server and counts toward no
 * score, here or there. Durations are compared, not rounded words a minute, so a verse exactly at a limit passes.
 * It is judged on the capped clock, so a long pause cannot hide keys that no person can type (ISC-196).
 */
export function plausiblePace({ keys }: Pick<TypedVerse, "keys">): boolean {
  const { length } = keys;
  if (length < 2) return true; // Nothing to time, as in `replay`.
  const time = cappedTime(keys);
  return (
    Number.isSafeInteger(timeAsTyped(keys)) && // The server works out from it when the verse was begun.
    time >= length * minAverageKeyMs &&
    time * maxVerseWpm >= length * 12_000
  );
}

/**
 * The same limit for the server's stored speeds, in characters a minute. The hair on top lets a verse exactly at the
 * limit pass whatever its division rounded to: one a millisecond faster is over by much more.
 */
export const fastestSpeed =
  Math.min(maxVerseWpm * 5, 60_000 / minAverageKeyMs) * (1 + 1e-9);
