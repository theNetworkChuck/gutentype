import { countDays, startOfDay } from "./calendar.ts";
import { type History, type Typing } from "./history.ts";
import { scoreWindow } from "./score.ts";

/** A pair of numbers in the engine's units: characters a minute, and 0..1. */
export type Pair = { readonly speed: number; readonly accuracy: number };

/** Some typing taken together. Each verse has equal weight. */
export type Stretch = Pair & {
  readonly verses: number;
  /** Days with typing in them, by the browser's calendar. */
  readonly days: number;
  /** Missed keys a verse. Null where a verse does not know its own. */
  readonly missed: number | null;
  /** When its first and last verse were finished. */
  readonly from: number;
  readonly to: number;
};

/** "same" also where the typing swings too much for the difference to mean anything. */
export type Way = "same" | "up" | "down";

export type Change = {
  /** Now minus before, in the unit of what is compared. */
  readonly by: number;
  /** The smallest change that would be named. */
  readonly least: number;
  readonly way: Way;
};

export type Comparison = {
  readonly now: Stretch;
  readonly before: Stretch;
  readonly speed: Change;
  readonly accuracy: Change;
};

/** A change is named only beyond this many standard errors of the difference (ISC-183). */
export const namedErrors = 2.5;

export type TrendStatus =
  | "started"
  | "flat"
  | "better"
  | "slipping"
  /** Speed up, accuracy down. */
  | "faster-more-misses"
  /** Speed down, accuracy up. */
  | "slower-fewer-misses";

/** The verdict since the first day (ISC-182, ISC-183): the latest 100 verses, or the latest half, against the rest. */
export type Trend = {
  readonly status: TrendStatus;
  /** Everything it rests on. */
  readonly all: Stretch;
  /** The latest run: with one verse, that verse. */
  readonly now: Stretch;
  /** Null exactly when the status is "started". */
  readonly compared: Comparison | null;
};

/** Today and the last 7 days, each against everything before it (ISC-185). */
export type Doing = {
  /** The latest day with typing in it. A page that says "today" checks `isToday` first. */
  readonly today: Stretch;
  readonly isToday: boolean;
  /** Null on a person's first day: that day is their usual. */
  readonly todayAgainst: Comparison | null;
  /** The 7 calendar days that end with that day. */
  readonly week: Stretch;
  readonly weekAgainst: Comparison | null;
  /** Everything before that day; on the first day, that day. */
  readonly usual: Stretch;
};

/** Null for no typing. */
export function stretch(typings: readonly Typing[]): Stretch | null {
  const verses = typings.length;
  if (verses === 0) return null;
  let speed = 0;
  let accuracy = 0;
  let missed: number | null = 0;
  let from = Infinity;
  let to = -Infinity;
  for (const typing of typings) {
    speed += typing.speed;
    accuracy += typing.accuracy;
    missed =
      missed == null || typing.missed == null ? null : missed + typing.missed;
    from = Math.min(from, typing.finishedAt);
    to = Math.max(to, typing.finishedAt);
  }
  return {
    speed: speed / verses,
    accuracy: accuracy / verses,
    verses,
    days: countDays(typings.map(({ finishedAt }) => finishedAt)),
    missed: missed == null ? null : missed / verses,
    ...{ from, to },
  };
}

/** Below this a difference is only how a computer adds up. */
const nothing = 1e-9;

/**
 * One number of one run against the other's. The standard error of the difference comes from how much the verses swing,
 * worked out twice: from all of them together, as if nothing had changed, and from each run on its own. The larger one
 * holds. The first keeps a handful of verses from naming anything: a single verse has no swing of its own, and under
 * eight in all can never pass. The second counts a run that swings more than the other.
 */
function change(
  now: readonly Typing[],
  before: readonly Typing[],
  of: keyof Pair,
): Change {
  const sums = (typings: readonly Typing[]) => {
    const count = typings.length;
    const mean = typings.reduce((sum, typing) => sum + typing[of], 0) / count;
    const squares = typings.reduce((sum, t) => sum + (t[of] - mean) ** 2, 0);
    return { count, mean, squares };
  };
  const a = sums(now);
  const b = sums(before);
  const by = a.mean - b.mean;
  const all = a.count + b.count;
  const squares = a.squares + b.squares + (by ** 2 * a.count * b.count) / all;
  const together = (squares / (all - 1)) * (1 / a.count + 1 / b.count);
  const own = ({ count, squares }: typeof a) =>
    count > 1 ? squares / (count - 1) / count : 0;
  const least = namedErrors * Math.sqrt(Math.max(together, own(a) + own(b)));
  const way = Math.abs(by) <= least + nothing ? "same" : by > 0 ? "up" : "down";
  return { by, least, way };
}

/** Some typing against what came before it. Null where one of the two is empty. */
export function compare(
  now: readonly Typing[],
  before: readonly Typing[],
): Comparison | null {
  const pair = [stretch(now), stretch(before)];
  if (pair[0] == null || pair[1] == null) return null;
  return {
    now: pair[0],
    before: pair[1],
    speed: change(now, before, "speed"),
    accuracy: change(now, before, "accuracy"),
  };
}

function statusOf({ speed, accuracy }: Comparison): TrendStatus {
  if (speed.way === "same" && accuracy.way === "same") return "flat";
  if (speed.way !== "down" && accuracy.way !== "down") return "better";
  if (speed.way !== "up" && accuracy.way !== "up") return "slipping";
  return speed.way === "up" ? "faster-more-misses" : "slower-fewer-misses";
}

/** Null only for an empty history. */
export function trend({ typings }: History): Trend | null {
  const all = stretch(typings);
  if (all == null) return null;
  const latest = Math.min(scoreWindow, Math.floor(typings.length / 2));
  const compared =
    latest === 0
      ? null
      : compare(typings.slice(-latest), typings.slice(0, -latest));
  return {
    status: compared == null ? "started" : statusOf(compared),
    all,
    now: compared?.now ?? all,
    compared,
  };
}

/** Null only for an empty history. */
export function doing({ typings }: History, now = Date.now()): Doing | null {
  const last = typings.at(-1);
  if (last == null) return null;
  /** From a day on, and everything before it. */
  const split = (from: number) => {
    const at = typings.findIndex(({ finishedAt }) => finishedAt >= from);
    return [typings.slice(at), typings.slice(0, at)] as const;
  };
  const day = startOfDay(last.finishedAt);
  const [ofDay, beforeDay] = split(day);
  const [ofWeek, beforeWeek] = split(startOfDay(day, -6));
  const today = stretch(ofDay)!;
  return {
    today,
    isToday: day === startOfDay(now),
    todayAgainst: compare(ofDay, beforeDay),
    week: stretch(ofWeek)!,
    weekAgainst: compare(ofWeek, beforeWeek),
    usual: stretch(beforeDay) ?? today,
  };
}

/** For each typing, the mean of the latest `size` up to it, itself included; fewer at the start. For the chart. */
export function rolling({ typings }: History, size: number): readonly Pair[] {
  // Added up again for each verse, in the order `score` adds, so that the last pair is exactly the score's.
  return typings.map((_, end) => {
    const start = Math.max(0, end + 1 - size);
    let speed = 0;
    let accuracy = 0;
    for (let i = start; i <= end; i++) {
      speed += typings[i].speed;
      accuracy += typings[i].accuracy;
    }
    const verses = end + 1 - start;
    return { speed: speed / verses, accuracy: accuracy / verses };
  });
}
