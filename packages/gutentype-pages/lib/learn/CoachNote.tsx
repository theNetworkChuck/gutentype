import { ScoreReadout } from "@gutentype/challenge";
import { type ReactNode } from "react";
import * as styles from "./Coach.module.less";
import { type Coach } from "./coach.ts";
import { ContinueReading } from "./ContinueReading.tsx";

/** The band of Learn past the letters: the coach's note, with the score and one button beside it. */
export function CoachNote({ coach }: { readonly coach: Coach }): ReactNode {
  return (
    <header className="gt-band gt-screen" data-gt="learn-glance">
      <div className={`gt-wrap gt-front ${styles.front}`}>
        <div className="gt-front__count">
          <h1 className="gt-kicker">Learn</h1>
          <p className={styles.note} data-gt="coach-note">
            Nothing to show yet.
          </p>
        </div>
        <div className="gt-front__go">
          <ScoreReadout
            view={coach.score}
            size="side"
            showBest={false}
            keysAt="line"
          />
          <ContinueReading />
        </div>
      </div>
    </header>
  );
}
