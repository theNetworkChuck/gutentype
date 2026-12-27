/**
 * Swapped in for Keybr's `page-practice/lib/practice/state/event-source-daily-goal.ts` (ISC-106). Keybr's counts Learn
 * alone and pops up "Daily goal reached!"; Gutentype's goal counts Learn and Read together and says so itself, once.
 * This one takes what Keybr's takes and never reports anything.
 */
export class DailyGoalEvents {
  /** What the replacements check looks for in the bundle. */
  static readonly replacementMarker = "GutentypeNoKeybrGoalAlert";

  constructor(_dailyGoal: unknown) {}

  append(_result: unknown, _listener: unknown): void {}
}
