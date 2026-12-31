import { type Keystroke } from "../record.ts";
import { cappedGap, isStop } from "../stop.ts";
import { type Span } from "../words.ts";
import { type DrillNumbers } from "./index.ts";

/**
 * How a part of a text was typed, stops left out. A part that was nothing but stops is as slow as a stop is long. Null
 * where nothing timed it: nothing comes before the first key of a text.
 */
export function measure(
  keys: readonly Keystroke[],
  [start, end]: Span,
): DrillNumbers | null {
  const part = keys.slice(start, end);
  const misses = part.filter(({ wrong }) => wrong !== undefined).length;
  const timed = (start === 0 ? part.slice(1) : part).map(({ ms }) => ms);
  const typed = timed.filter((ms) => !isStop(ms));
  const gaps = typed.length > 0 ? typed : timed.map(cappedGap);
  const time = gaps.reduce((sum, ms) => sum + ms, 0);
  return time > 0 ? { speed: (60_000 * gaps.length) / time, misses } : null;
}

/** Each one with equal weight. Null for none. */
export function mean(numbers: readonly DrillNumbers[]): DrillNumbers | null {
  if (numbers.length === 0) return null;
  const of = (pick: (one: DrillNumbers) => number) =>
    numbers.reduce((sum, one) => sum + pick(one), 0) / numbers.length;
  return {
    speed: of(({ speed }) => speed),
    misses: of(({ misses }) => misses),
  };
}
