import {
  type GoalProgress,
  type History,
  type HistoryRow,
  type Stretch,
  type Typing,
  type VerseFacts,
  type WaysToType,
  type WeekGoal,
  weekOf,
} from "@gutentype/engine";
import {
  trueBests,
  trueChapters,
  trueDoing,
  trueNewBests,
  trueRolling,
  trueStretch,
  trueTrend,
} from "./coach-truth.test-helper.ts";

/*
 * The engine as Learn's own files see it in `coach-wiring.test.tsx`: the same names, each sum answered with the number
 * worked out the long way. What a page shows is then held against numbers the engine had no part in.
 */

export * from "@gutentype/engine";

export const stretch = (typings: readonly Typing[]): Stretch | null =>
  typings.length > 0 ? trueStretch(typings) : null;
export const trend = trueTrend;
export const doing = trueDoing;
export const rolling = trueRolling;
export const bests = trueBests;
export const newBests = trueNewBests;
export const finishedChapters = trueChapters;

/** Two chapters where there are rows, one where the page handed over none. */
export const weekGoal = (
  rows: readonly HistoryRow[],
  _facts: VerseFacts,
  now: number,
): WeekGoal => ({
  week: weekOf(now),
  mark: { lever: "accuracy", at: 0.985, above: false },
  chapters: rows.length > 0 ? 2 : 1,
});

/** The latest finished chapter counts for this week, and met its goal. */
export function goalProgress(history: History): GoalProgress {
  const ever = trueChapters(history);
  const week = ever.slice(-1).map((chapter) => ({ chapter, met: true }));
  return { week, met: 1, done: false, ever, finished: ever.length };
}

/** Suggests the other lever than the goal's, so that the two cannot be taken for each other. */
export const waysToType = (_history: History, goal: WeekGoal): WaysToType => ({
  accuracy: { mark: goal.mark, worth: 1 },
  speed: { mark: { lever: "speed", at: 485, above: true }, worth: 2 },
  suggested: "speed",
});
