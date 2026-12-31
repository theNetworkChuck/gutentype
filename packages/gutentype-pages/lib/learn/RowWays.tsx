import { type ReactNode } from "react";
import { type RowProps } from "./coach.ts";
import { CoachRow } from "./CoachRow.tsx";
import { DrillList } from "./DrillList.tsx";
import * as styles from "./Ways.module.less";
import { useWeekGoal, WeekGoal } from "./WeekGoal.tsx";

/** The week's goal and the drills (ISC-200, ISC-202). The goal is kept from here, whether the row is open or not. */
export function RowWays({ coach, open, onToggle }: RowProps): ReactNode {
  const { view } = coach;
  const goal = useWeekGoal(coach);
  return (
    <CoachRow
      row="ways"
      line="A goal for the week, and drills"
      open={open}
      onToggle={onToggle}
    >
      {view.pending || goal == null ? (
        <p>Reading your verses.</p>
      ) : (
        <>
          <div className={styles.pair}>
            <WeekGoal history={view.history} goal={goal} />
          </div>
          <DrillList coach={coach} />
        </>
      )}
    </CoachRow>
  );
}
