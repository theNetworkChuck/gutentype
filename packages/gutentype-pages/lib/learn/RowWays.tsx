import { type DrillRequest } from "@gutentype/engine";
import { type ReactNode, useMemo } from "react";
import { type Coach, type RowProps } from "./coach.ts";
import { CoachRow } from "./CoachRow.tsx";
import { DrillList } from "./DrillList.tsx";
import { plural } from "./format.ts";
import { TwoWays } from "./TwoWays.tsx";
import * as styles from "./Ways.module.less";
import { useWeekGoal, WeekGoal } from "./WeekGoal.tsx";
import { drillMaker, lastChapter } from "./work-parts.tsx";

/** The week's goal, the next chapter's two ways and the drills (ISC-200, ISC-202, ISC-203). The goal is kept from here, whether the row is open or not. */
export function RowWays({ coach, open, onToggle }: RowProps): ReactNode {
  const { view } = coach;
  const goal = useWeekGoal(coach);
  const drills = useMemo(() => drillsOffered(coach), [coach]);
  const reading = view.pending || goal == null;
  return (
    <CoachRow
      row="ways"
      line={reading ? "Reading your verses" : waysLine(drills)}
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

/** How many drills `DrillList` offers: the words of the chapter typed last, a clean verse and a faster one. */
function drillsOffered({ view: { history }, lesson }: Coach): number {
  const last = lastChapter(history, lesson.corpus.pack);
  const requests: DrillRequest[] = [{ kind: "clean" }, { kind: "fast" }];
  if (last) requests.unshift({ kind: "words", ...last });
  const make = drillMaker(history, lesson);
  return requests.filter((request) => make(request) != null).length;
}

const waysLine = (drills: number): string =>
  drills === 0
    ? "A goal and two ways to type the next chapter"
    : `A goal, two ways to type the next chapter, ${plural(drills, "drill")}`;
