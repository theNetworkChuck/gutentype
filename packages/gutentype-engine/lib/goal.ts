import { bests } from "./bests.ts";
import { startOfDay } from "./calendar.ts";
import { chapterFrom, chapterKey } from "./chapters.ts";
import {
  type FinishedChapter,
  finishedChapters,
  type History,
  historyOf,
  type HistoryRow,
  typingsIn,
  type VerseFacts,
} from "./history.ts";
import { worthOf } from "./moves.ts";
import { scoreWindow } from "./score.ts";
import { type Pair, stretch } from "./trend.ts";

/** What a person works on. */
export type Lever = "accuracy" | "speed";

/** A level to type at. */
export type Mark = {
  readonly lever: Lever;
  /** 0..1 for accuracy, characters a minute for speed. */
  readonly at: number;
  /** Only better than this meets it ("faster than your best chapter"). Otherwise the level itself does. */
  readonly above: boolean;
};

/** The accuracy no goal asks less than, and at which the lever becomes speed. */
export const goalAccuracy = 0.98;

/** One week's goal (ISC-202). Plain JSON: `keptStore` keeps it as it is. */
export type WeekGoal = {
  /** The Monday it starts on, by the browser's calendar: "2026-12-28". */
  readonly week: string;
  /** The goal's own mark; its lever is the suggested way to type the next chapter. */
  readonly mark: Mark;
  /** How many chapters have to meet it. */
  readonly chapters: 1 | 2;
};

export type GoalChapter = {
  readonly chapter: FinishedChapter;
  readonly met: boolean;
};

export type GoalProgress = {
  /** The chapters that count for this week, in the order they were finished. */
  readonly week: readonly GoalChapter[];
  /** How many of those met the mark. */
  readonly met: number;
  readonly done: boolean;
  /** Every finished chapter that met the mark, this week's included. */
  readonly ever: readonly FinishedChapter[];
  /** Out of so many finished chapters. */
  readonly finished: number;
};

export type WayToType = {
  readonly mark: Mark;
  /** What holding the mark for 100 verses would add to the score. Null for an empty history. */
  readonly worth: number | null;
};

/** The next chapter, two ways (ISC-203). */
export type WaysToType = {
  readonly accuracy: WayToType;
  readonly speed: WayToType;
  readonly suggested: Lever;
};

/** A number as every page shows it, to one decimal: percent for accuracy, words a minute for speed. */
export const asShown = (lever: Lever, value: number): number =>
  Math.round((lever === "accuracy" ? value * 100 : value / 5) * 10) / 10;

/** Whether a verse or a chapter meets a mark, judged on the numbers as the page shows them, to one decimal. */
export function meets({ lever, at, above }: Mark, numbers: Pair): boolean {
  const value = asShown(lever, numbers[lever]);
  const wanted = asShown(lever, at);
  return above ? value > wanted : value >= wanted;
}

/** From the Monday of a week to the next one, in Unix milliseconds. */
function boundsOf(week: string): readonly [from: number, to: number] {
  const [year, month, day] = week.split("-").map(Number);
  const from = new Date(year, month - 1, day).getTime();
  return [from, startOfDay(from, 7)];
}

/** The Monday of the week a moment is in, by the browser's calendar. */
export function weekOf(now = Date.now()): string {
  const day = new Date(now);
  day.setHours(12, 0, 0, 0); // No change of the clocks can move it to another day.
  day.setDate(day.getDate() - ((day.getDay() + 6) % 7));
  const two = (n: number) => String(n).padStart(2, "0");
  return `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`;
}

/** The chapters a mark is taken from. */
const recentChapters = 12;

/**
 * The level about a quarter of these chapters reached: to the nearest half a percent or word a minute, or to the one on
 * its other side. Where far more or far fewer than a quarter reached either, it is the level itself, as a page shows it.
 */
function quarterMark(lever: Lever, chapters: readonly FinishedChapter[]): Mark {
  /** `shown` is in percent or words a minute. */
  const markAt = (shown: number): Mark => ({
    lever,
    at: lever === "speed" ? shown * 5 : Math.max(goalAccuracy, shown / 100),
    above: false,
  });
  const quarter = Math.max(1, chapters.length / 4);
  const fits = (mark: Mark) => {
    const reached = chapters.filter((chapter) => meets(mark, chapter)).length;
    return Math.abs(reached - quarter) <= chapters.length / 12;
  };
  const level = chapters
    .map((chapter) => asShown(lever, chapter[lever]))
    .sort((a, b) => b - a)[Math.round(quarter) - 1];
  const step = lever === "speed" ? 1 : 0.5;
  const nearest = Math.round(level / step) * step;
  const other = nearest + (level > nearest ? step : -step);
  return [nearest, other].map(markAt).find(fits) ?? markAt(level);
}

/**
 * The goal of the week `now` is in, from the verse rows typed before that week began and nothing else, so that every
 * browser of an account works out the same one. Ask `keptStore` for the week's kept goal first.
 */
export function weekGoal(
  rows: readonly HistoryRow[],
  facts: VerseFacts,
  now = Date.now(),
): WeekGoal {
  const week = weekOf(now);
  const [monday] = boundsOf(week);
  const before = historyOf(
    rows.filter(({ ts }) => ts < monday),
    [],
    { ...facts, textOf: () => null }, // Only the missed keys need it, and no goal is about those.
  );
  const right: Mark = { lever: "accuracy", at: goalAccuracy, above: false };
  const latest = stretch(before.typings.slice(-scoreWindow));
  const finished = finishedChapters(before);
  const recent = finished.slice(-recentChapters);
  const month = startOfDay(monday, -28);
  const inMonth = finished.filter(({ finishedAt }) => finishedAt >= month);
  let mark = right;
  if (latest != null) {
    const lever = meets(right, latest) ? "speed" : "accuracy";
    // Without a finished chapter: as fast as this person types.
    if (recent.length > 0) mark = quarterMark(lever, recent);
    else if (lever === "speed")
      mark = { lever, at: Math.round(latest.speed / 5) * 5, above: false };
  }
  return { week, mark, chapters: inMonth.length < 2 * 4 ? 1 : 2 };
}

/**
 * How the goal's week is going. A chapter counts when its last verse and more than half of its verses were typed inside
 * the week. One finished before and typed again counts by the same rule, with the latest typing of each verse, which is
 * all that a browser without the keystrokes knows of it: so every browser counts the same chapters.
 */
export function goalProgress(history: History, goal: WeekGoal): GoalProgress {
  const [from, to] = boundsOf(goal.week);
  const inside = ({ finishedAt }: { readonly finishedAt: number }) =>
    finishedAt >= from && finishedAt < to;
  const counts = (chapter: FinishedChapter) =>
    inside(chapter) &&
    chapter.typings.filter(inside).length * 2 > chapter.typings.length;
  const touched = new Set(history.typings.filter(inside).map(chapterKey));
  const week = new Set<FinishedChapter>();
  const finished = finishedChapters(history).map((chapter) => {
    if (!touched.has(chapterKey(chapter))) return chapter;
    if (counts(chapter)) {
      week.add(chapter);
      return chapter;
    }
    const again = chapterFrom(
      new Map(
        typingsIn(history, chapter)
          .filter(({ finishedAt }) => finishedAt < to)
          .map((typing) => [typing.verse, typing]),
      ),
    );
    if (!counts(again)) return chapter;
    week.add(again);
    return again;
  });
  const byTime = (a: FinishedChapter, b: FinishedChapter) => a.end - b.end;
  const ever = finished
    .filter((chapter) => meets(goal.mark, chapter))
    .sort(byTime);
  const met = ever.filter((chapter) => week.has(chapter)).length;
  return {
    week: [...week]
      .sort(byTime)
      .map((chapter) => ({ chapter, met: ever.includes(chapter) })),
    met,
    done: met >= goal.chapters,
    ever,
    finished: finished.length,
  };
}

/** Both ways to type the next chapter, from everything typed so far. */
export function waysToType(history: History, goal: WeekGoal): WaysToType {
  const usual = stretch(history.typings.slice(-scoreWindow));
  const right: Mark =
    goal.mark.lever === "accuracy"
      ? goal.mark
      : { lever: "accuracy", at: goalAccuracy, above: false };
  // Before the first finished chapter there is none to beat: a little faster than usual.
  const best = bests(history)?.chapter?.speed ?? (usual?.speed ?? 0) * 1.03;
  return {
    accuracy: {
      mark: right,
      worth: usual && worthOf(history, { ...usual, accuracy: right.at }),
    },
    speed: {
      mark: { lever: "speed", at: best, above: true },
      worth: usual && worthOf(history, { ...usual, speed: best }),
    },
    suggested: goal.mark.lever,
  };
}
