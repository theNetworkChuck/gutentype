import { type Keystroke } from "./record.ts";

/** The longest gap before a key that still counts as typing, in milliseconds. */
export const stopMs = 5000;

/** The one test for a stop: more than 5 seconds went by before the key. */
export const isStop = (ms: number): boolean => ms > stopMs;

/** How long a gap counts on a capped clock: a stop is 5 seconds, and everything else what it was. */
export const cappedGap = (ms: number): number => (isStop(ms) ? stopMs : ms);

/** Whether a verse was typed with a stop in it. Nothing was timed before the first key. */
export const holdsStop = (keys: readonly Keystroke[]): boolean =>
  keys.some(({ ms }, index) => index > 0 && isStop(ms));
