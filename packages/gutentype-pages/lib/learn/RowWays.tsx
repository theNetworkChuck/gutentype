import { type ReactNode } from "react";
import { type RowProps } from "./coach.ts";
import { CoachRow } from "./CoachRow.tsx";
import { DrillList } from "./DrillList.tsx";
import { TwoWays } from "./TwoWays.tsx";
import * as styles from "./Ways.module.less";
import { useWeekGoal, WeekGoal } from "./WeekGoal.tsx";

/** The week's goal, the next chapter's two ways and the drills (ISC-200, ISC-202, ISC-203). The goal is kept from here, whether the row is open or not. */
export function RowWays({ coach, open, onToggle }: RowProps): ReactNode {
  const { view } = coach;
  const goal = useWeekGoal(coach);
  return (
    <CoachRow
      row="ways"
      line="A goal, two ways to type the next chapter, and drills"
      open={open}
      onToggle={onToggle}
    >
      {view.pending || goal == null ? (
        <p>Reading your verses.</p>
      ) : (
        <>
          <div className={styles.pair}>
            <WeekGoal history={view.history} goal={goal} />
            <TwoWays coach={coach} goal={goal} />
          </div>
          <DrillList coach={coach} />
        </>
      )}
    </CoachRow>
  );
}
