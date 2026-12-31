import {
  type FinishedChapter,
  type History,
  type HistoryRow,
  type VerseFacts,
} from "./history.ts";
import { type Pair } from "./trend.ts";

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

/** The Monday of the week a moment is in, by the browser's calendar. */
export function weekOf(now = Date.now()): string {
  const day = new Date(now);
  day.setHours(12, 0, 0, 0); // No change of the clocks can move it to another day.
  day.setDate(day.getDate() - ((day.getDay() + 6) % 7));
  const two = (n: number) => String(n).padStart(2, "0");
  return `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`;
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
  void [rows, facts];
  return {
    week: weekOf(now),
    mark: { lever: "accuracy", at: goalAccuracy, above: false },
    chapters: 1,
  };
}

/** How the goal's week is going. */
export function goalProgress(history: History, goal: WeekGoal): GoalProgress {
  void [history, goal];
  return { week: [], met: 0, done: false, ever: [], finished: 0 };
}

/** Both ways to type the next chapter, from everything typed so far. */
export function waysToType(history: History, goal: WeekGoal): WaysToType {
  void history;
  return {
    accuracy: {
      mark: { lever: "accuracy", at: goalAccuracy, above: false },
      worth: null,
    },
    speed: { mark: { lever: "speed", at: 0, above: true }, worth: null },
    suggested: goal.mark.lever,
  };
}
