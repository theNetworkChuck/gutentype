import {
  keyboardRows,
  measure,
  type ScoreNumbers,
  type ScoreRow,
  scoreWindow,
} from "./score.ts";

export type Verdict =
  | {
      readonly status: "early";
      readonly remaining: number;
      readonly baseline: null;
      readonly then: null;
      readonly now: null;
    }
  | {
      readonly status: "better" | "flat" | "slipping";
      readonly remaining: 0;
      readonly baseline: "four-weeks" | "first";
      readonly then: ScoreNumbers;
      readonly now: ScoreNumbers;
    };

export function verdict(
  rows: readonly ScoreRow[],
  today = Date.now(),
): Verdict {
  const keyboard = keyboardRows(rows);
  const remaining = 2 * scoreWindow - keyboard.length;
  if (remaining > 0) {
    return {
      status: "early",
      remaining,
      baseline: null,
      then: null,
      now: null,
    };
  }

  // The local calendar day, even across a change in daylight saving time.
  const day = new Date(today);
  const cutoff = new Date(
    day.getFullYear(),
    day.getMonth(),
    day.getDate() - 28,
  ).getTime();
  // Never a verse of the latest window, which would be compared with itself.
  const before = keyboard
    .slice(0, -scoreWindow)
    .filter((row) => row.finishedAt < cutoff);
  const full = before.length >= scoreWindow;
  const then = measure(
    full ? before.slice(-scoreWindow) : keyboard.slice(0, scoreWindow),
  );
  const now = measure(keyboard.slice(-scoreWindow));
  // Compare integers so equality at either boundary stays flat, even for a zero baseline.
  const change = (now.score - then.score) * 100;
  const threshold = then.score * 3;
  return {
    status:
      change > threshold ? "better" : change < -threshold ? "slipping" : "flat",
    remaining: 0,
    baseline: full ? "four-weeks" : "first",
    then,
    now,
  };
}
