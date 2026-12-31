import { type NextVerse } from "@gutentype/challenge";
import { type Pack } from "@gutentype/content";
import {
  asShown,
  type Comparison,
  type Doing,
  type History,
  type Mark,
  type TrendStatus,
  typingsIn,
  type Way,
  type WeekGoal,
  weekOf,
} from "@gutentype/engine";
import { type SymName } from "@gutentype/ink";
import { type Coach } from "./coach.ts";
import { dayText } from "./format.ts";

/** Where there is no number to say: the verses are still being read, or there are none. Null: there is something. */
export function nothingYet({ view }: Coach): string | null {
  if (view.pending) return "Reading your verses.";
  const { typings, leftOut } = view.history;
  if (typings.length > 0) return null;
  return leftOut.touch > 0
    ? "Only verses typed on a keyboard count here. Type one in Read and this page says how you type."
    : "No verse typed in Read yet. Type one and this page says how you type.";
}

export const speedWords: Readonly<Record<Way, string>> = {
  same: "same as usual",
  up: "faster than usual",
  down: "slower than usual",
};

/** Keys right going up is fewer misses. */
export const rightWords: Readonly<Record<Way, string>> = {
  same: "same as usual",
  up: "fewer misses than usual",
  down: "more misses than usual",
};

/*
 * The week is set against what came before its 7 days. "Your usual" is everything before today, most of the week with it,
 * so these name the number the word was decided from and never say "usual".
 */

/** `faster than the 40.0 before` */
export const weekSpeedWords: Readonly<Record<Way, (was: string) => string>> = {
  same: (was) => `about the same as the ${was} before`,
  up: (was) => `faster than the ${was} before`,
  down: (was) => `slower than the ${was} before`,
};

/** `fewer misses, 95.0% before`: the share of keys right, as the number above it. */
export const weekRightWords: Readonly<Record<Way, (was: string) => string>> = {
  same: weekSpeedWords.same,
  up: (was) => `fewer misses, ${was} before`,
  down: (was) => `more misses, ${was} before`,
};

/** `slower than usual, with more misses` */
export function againstUsual({ speed, accuracy }: Comparison): string {
  const fast = { ...speedWords, same: "as fast as usual" }[speed.way];
  const right = {
    same: "with the usual misses",
    up: "with fewer misses",
    down: "with more misses",
  }[accuracy.way];
  return `${fast}, ${right}`;
}

/** The latest day with typing in it, which is not always today: `Today`, or `Dec 29`. */
export const dayName = ({ today, isToday }: Doing, now: number): string =>
  isToday ? "Today" : dayText(today.to, now);

export type VerdictWords = {
  readonly word: string;
  /** Null is the dash of "no change". */
  readonly sym: SymName | null;
};

export const verdictWords: Readonly<Record<TrendStatus, VerdictWords>> = {
  "started": { word: "Started", sym: "ring" },
  "flat": { word: "Flat", sym: null },
  "better": { word: "Better", sym: "up" },
  "slipping": { word: "Slipping", sym: "down" },
  "faster-more-misses": { word: "Faster, with more misses", sym: "up" },
  "slower-fewer-misses": { word: "Slower, with fewer misses", sym: "down" },
};

/**
 * The next chapter, unless finishing it would not count for the goal's week: that takes more than half of its verses
 * typed inside the week (ISC-202), so half of them typed before it are too many.
 */
export function nextThatCounts(
  next: NextVerse | null,
  pack: Pack,
  history: History,
  { week }: WeekGoal,
): NextVerse | null {
  if (next == null) return null;
  const place = { pack: pack.id, book: next.book.id, chapter: next.chapter };
  const latest = new Map(
    typingsIn(history, place).map(({ verse, finishedAt }) => [
      verse,
      finishedAt,
    ]),
  );
  const before = [...latest.values()].filter((at) => weekOf(at) < week).length;
  return before * 2 < history.facts.versesIn(place) ? next : null;
}

/** `John 1`: the chapter to finish, where the goal is one more and it is known which comes next (ISC-202). */
export const chapterToFinish = (
  { chapters }: WeekGoal,
  done: boolean,
  next: NextVerse | null,
): string | null =>
  chapters === 1 && !done && next != null
    ? `${next.book.name} ${next.chapter}`
    : null;

/** `98% right or better`, `98.5% right or better`, `97 words a minute or faster`. */
export function markText({ lever, at, above }: Mark): string {
  const value = asShown(lever, at);
  if (lever === "accuracy") {
    return above ? `better than ${value}% right` : `${value}% right or better`;
  }
  return above
    ? `faster than ${value} words a minute`
    : `${value} words a minute or faster`;
}
