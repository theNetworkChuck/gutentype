import { fraction, Sym } from "@gutentype/ink";
import { clsx } from "clsx";
import { type ReactNode } from "react";
import { dailyGoal } from "./daily/daily-goal.ts";
import { type DaysView } from "./days/store.ts";
import { goalCopy } from "./goal-copy.ts";

export type GoalBarProps = {
  /** From `useDays()`. */
  readonly view: Pick<DaysView, "days" | "goal" | "pending">;
  readonly className?: string;
};

/**
 * Today's minutes of the daily goal (ISC-103, ISC-106), the same on every page that shows it. Once the goal is met it
 * says so with a mark and a word. With the goal switched off, or before the records are read, it draws nothing. Root
 * `data-gt="goal-bar"` with `data-minutes`, `data-goal` and `data-met`, so a flow can compare pages.
 */
export function GoalBar({ view, className }: GoalBarProps): ReactNode {
  const { goal, minutes, value, met } = dailyGoal(view.days, view.goal);
  if (view.pending || goal === 0) return null;
  // Whole minutes only: 29.9 of 30 is 29, so the number never says 30 before the goal is met.
  const whole = Math.floor(minutes);
  return (
    <div
      className={clsx("gt-goal", className)}
      data-gt="goal-bar"
      data-minutes={whole}
      data-goal={goal}
      data-met={met}
    >
      <span className="gt-label">
        {met ? (
          <>
            <Sym name="tick" /> {goalCopy.met}
            <span className="gt-goal__more">
              : {goalCopy.minutesTyped(whole)}
            </span>
          </>
        ) : (
          goalCopy.minutesToday(whole, goal)
        )}
      </span>
      <div className="gt-goal__bar" aria-hidden="true">
        <i style={fraction(value)} />
      </div>
    </div>
  );
}
