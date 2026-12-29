import {
  measure,
  scoreWindow,
  type Spot,
  type SpotMeasure,
  type TypedVerse,
  type Verdict,
  type WeakSpot,
} from "@gutentype/engine";
import { type SymName } from "@gutentype/ink";

/*
 * What the Learn page says about a person's typing, worked out from the keystroke record of Read and nothing else
 * (ISC-158).
 */

export const wpm = (charactersAMinute: number): number =>
  Math.round(charactersAMinute / 5);
export const percent = (fraction: number): number => Math.round(fraction * 100);

export type Change = {
  readonly now: number;
  readonly then: number;
  readonly way: "up" | "down" | "same";
};

const change = (now: number, then: number): Change => ({
  now,
  then,
  way: now > then ? "up" : now < then ? "down" : "same",
});

export type Answer =
  | { readonly status: "early"; readonly typed: number; readonly need: number }
  | {
      readonly status: "better" | "flat" | "slipping";
      readonly baseline: "four-weeks" | "first";
      readonly speed: Change;
      readonly accuracy: Change;
    };

/** The one answer, in the whole numbers the page shows, so that a direction never disagrees with what is read. */
export function answerOf(verdict: Verdict): Answer {
  if (verdict.status === "early") {
    const need = 2 * scoreWindow;
    return { status: "early", typed: need - verdict.remaining, need };
  }
  const { status, baseline, then, now } = verdict;
  return {
    status,
    baseline,
    speed: change(wpm(now.speed), wpm(then.speed)),
    accuracy: change(percent(now.accuracy), percent(then.accuracy)),
  };
}

/** The word, and a shape beside it: the answer is never in the colour alone. Flat has a dash of its own. */
export const answerWords: Readonly<
  Record<Answer["status"], readonly [word: string, sym: SymName | null]>
> = {
  early: ["Too early to say", "ring"],
  better: ["Better", "up"],
  flat: ["Flat", null],
  slipping: ["Slipping", "down"],
};

export type Week = {
  readonly start: Date;
  /** Words a minute and percent of keys right, over the verses of the week. */
  readonly speed: number;
  readonly accuracy: number;
  /** Its place among the weeks shown, the oldest 0. */
  readonly at: number;
};

export const weeksShown = 6;

/** The last weeks typed in Read on a keyboard, today in the last one. A week without typing is left out, not drawn as 0. */
export function weeksOf(
  records: readonly TypedVerse[],
  today: number,
): readonly Week[] {
  const day = new Date(today);
  const startOf = (at: number) =>
    // By the calendar, so a change of the clocks moves no week.
    new Date(
      day.getFullYear(),
      day.getMonth(),
      day.getDate() - 6 - 7 * (weeksShown - 1 - at),
    );
  const starts = Array.from({ length: weeksShown }, (_, at) => startOf(at));
  const rows: TypedVerse[][] = starts.map(() => []);
  for (const record of records) {
    if (record.touch) continue;
    const at = starts.findLastIndex(
      (start) => record.finishedAt >= start.getTime(),
    );
    if (at >= 0) rows[at].push(record);
  }
  return rows.flatMap((week, at) => {
    if (week.length === 0) return [];
    const { speed, accuracy } = measure(week);
    return [
      { start: starts[at], speed: speed / 5, accuracy: accuracy * 100, at },
    ];
  });
}

type Average = { readonly speed: number; readonly missed: number };

const closes: Readonly<Record<Spot["level"], string>> = {
  letter: "A letter closes",
  word: "A word closes",
  pattern: "A sentence pattern closes",
  symbol: "Capitals and punctuation close",
};

/**
 * What the open spots close at: one line where they all share an average, else a line for each kind whose own spots
 * share one. A kind without a single number has no line, so a line never stands there without its numbers.
 */
export function closingAverages(
  open: readonly WeakSpot[],
): readonly (Average & { readonly name: string })[] {
  const shared = sharedAverage(open.map(({ average }) => average));
  if (shared != null) return [{ name: "A spot closes", ...shared }];
  return (["letter", "word", "pattern", "symbol"] as const).flatMap((level) => {
    const own = sharedAverage(
      open
        .filter(({ spot }) => spot.level === level)
        .map(({ average }) => average),
    );
    return own != null ? [{ name: closes[level], ...own }] : [];
  });
}

/** The average every one of these spots closes at, or null where they differ. */
export function sharedAverage(
  averages: readonly SpotMeasure[],
): Average | null {
  const [first, ...others] = averages.map(({ speed, missRate }) => ({
    speed: wpm(speed),
    missed: percent(missRate),
  }));
  return first != null &&
    others.every((a) => a.speed === first.speed && a.missed === first.missed)
    ? first
    : null;
}

/** How many times as often, a whole number but for the small ones, where a half still says something. */
export const timesWords = (times: number): string =>
  times.toLocaleString("en-US", { maximumFractionDigits: times < 3 ? 1 : 0 });

export const dayName = (date: Date): string =>
  date.toLocaleDateString("en-US", { month: "short", day: "numeric" });

/** `The word “through”` inside a sentence. */
export const inSentence = (name: string): string =>
  name.replace(/^./u, (ch) => ch.toLowerCase());
