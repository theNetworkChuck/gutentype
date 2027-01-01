import { fraction, Sym } from "@gutentype/ink";
import { clsx } from "clsx";
import { type ReactNode } from "react";
import { dailyGoal, verseGoal } from "./daily/daily-goal.ts";
import { localDate } from "./daily/dates.ts";
import { type DaysView } from "./days/store.ts";
import { goalCopy } from "./goal-copy.ts";

export type GoalBarProps = {
  /** From `useDays()`. */
  readonly view: Pick<DaysView, "days" | "goal" | "pending" | "verses">;
  /** On Learn's own screens, where no verse is typed: the minutes are what moves. */
  readonly learn?: boolean;
  readonly className?: string;
};

/**
 * Today's five verses, and on Learn's screens the minutes that also make a day count (ISC-103, ISC-106, ISC-215).
 * Elsewhere the minutes show only for someone who has typed some and no verse. Once the goal is met it says so with a
 * mark and a word. With the goal switched off, or before the records are read, it draws nothing. Root
 * `data-gt="goal-bar"` with `data-minutes`, `data-verses`, `data-goal` and `data-met`, so a flow can compare pages.
 */
export function GoalBar({
  view,
  learn = false,
  className,
}: GoalBarProps): ReactNode {
  const { goal, minutes, value, met } = dailyGoal(view.days, view.goal);
  const verses = view.verses?.date === localDate() ? view.verses.count : 0;
  if (view.pending || goal === 0) return null;
  // Whole minutes only: 29.9 of 30 is 29, so the number never says 30 before the goal is met.
  const whole = Math.floor(minutes);
  // A first verse under way has its minutes too, and the words must not change while it is typed.
  const inMinutes = met
    ? verses < verseGoal
    : learn || (verses === 0 && whole >= 3);
  const filled = met ? 1 : inMinutes ? value : Math.min(1, verses / verseGoal);
  return (
    <div
      className={clsx("gt-goal", className)}
      data-gt="goal-bar"
      data-minutes={whole}
      data-verses={verses}
      data-goal={goal}
      data-met={met}
    >
      <span className="gt-label">
        {met ? (
          <>
            <Sym name="tick" /> {goalCopy.met}
            <span className="gt-goal__more">
              :{" "}
              {inMinutes
                ? goalCopy.minutesTyped(whole)
                : goalCopy.versesTyped(verses)}
            </span>
          </>
        ) : (
          <>
            {inMinutes
              ? goalCopy.minutesToday(whole, goal)
              : goalCopy.versesToday(verses, verseGoal)}
          </>
        )}
      </span>
      <div className="gt-goal__bar" aria-hidden="true">
        <i style={fraction(filled)} />
      </div>
    </div>
  );
}
