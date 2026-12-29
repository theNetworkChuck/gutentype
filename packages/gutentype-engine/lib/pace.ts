import { type TypedVerse } from "./record.ts";
import { maxVerseWpm, minAverageKeyMs } from "./wire.ts";

/**
 * Whether a person can have typed this verse so fast. One that fails is not stored by the server and counts toward no
 * score, here or there. Durations are compared, not rounded words a minute, so a verse exactly at a limit passes.
 */
export function plausiblePace({ keys }: Pick<TypedVerse, "keys">): boolean {
  const { length } = keys;
  if (length < 2) return true; // Nothing to time, as in `replay`.
  let time = 0; // As `replay` has it, without the cost of its other numbers.
  for (let i = 1; i < length; i++) time += keys[i].ms;
  time = Math.round(time);
  return (
    Number.isSafeInteger(time) &&
    time >= length * minAverageKeyMs &&
    time * maxVerseWpm >= length * 12_000
  );
}
