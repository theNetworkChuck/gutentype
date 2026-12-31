import { type ReactNode } from "react";
import { type RowProps } from "./coach.ts";
import { CoachRow } from "./CoachRow.tsx";
import { DrillList } from "./DrillList.tsx";
import { plural } from "./format.ts";
import { TwoWays } from "./TwoWays.tsx";
import * as styles from "./Ways.module.less";
import { useWeekGoal, WeekGoal } from "./WeekGoal.tsx";
import { drillsOffered } from "./work-parts.tsx";

/** The week's goal, the next chapter's two ways and the drills (ISC-200, ISC-202, ISC-203). The goal is kept from here, whether the row is open or not. */
export function RowWays({ coach, open, onToggle }: RowProps): ReactNode {
  const { view, lesson } = coach;
  const goal = useWeekGoal(coach);
  const reading = view.pending || goal == null;
  return (
    <CoachRow
      row="ways"
      line={
        reading
          ? "Reading your verses"
          : waysLine(drillsOffered(view.history, lesson).length)
      }
      open={open}
      onToggle={onToggle}
    >
      {reading ? (
        <p>Reading your verses.</p>
      ) : (
        <>
          <div className={styles.pair}>
            <WeekGoal coach={coach} goal={goal} />
            <TwoWays coach={coach} goal={goal} />
          </div>
          <DrillList coach={coach} />
        </>
      )}
    </CoachRow>
  );
}

const waysLine = (drills: number): string =>
  drills === 0
    ? "A goal and two ways to type the next chapter"
    : `A goal, two ways to type the next chapter, ${plural(drills, "drill")}`;
