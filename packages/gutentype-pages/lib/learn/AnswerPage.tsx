import { ScoreReadout, useScore } from "@gutentype/challenge";
import {
  spots,
  type TypedVerse,
  verdict,
  type VerseIndex,
} from "@gutentype/engine";
import { Heading, Sym } from "@gutentype/ink";
import { views } from "@gutentype/ink/lib/practice-kit.ts";
import { useView } from "@keybr/widget";
import { clsx } from "clsx";
import { type ReactNode, useMemo, useState } from "react";
import { Link } from "react-router";
import { ContinueReading } from "./ContinueReading.tsx";
import * as styles from "./Engine.module.less";
import { KeysLine } from "./KeysLine.tsx";
import {
  type Answer,
  answerOf,
  answerWords,
  type Change,
  inSentence,
  weeksOf,
} from "./progress.ts";
import { hasLesson, lessonAddress } from "./spot-lesson.ts";
import { Spots } from "./Spots.tsx";
import { useStage } from "./stage.ts";
import { WeeksChart } from "./WeeksChart.tsx";

/**
 * Learn past the letters: am I getting better, in one word, with the numbers behind it, the score and the next lesson
 * (ISC-160), and under that each weak spot then and now. All of it is measured on Read (ISC-158).
 */
export function AnswerPage({
  records,
  index,
}: {
  readonly records: readonly TypedVerse[];
  /** Null until it is loaded, or when it could not be. */
  readonly index: VerseIndex | null;
}): ReactNode {
  useStage("answer");
  const [today] = useState(() => Date.now());
  const answer = useMemo(
    () => answerOf(verdict(records, today)),
    [records, today],
  );
  const list = useMemo(() => spots(records), [records]);
  const weeks = useMemo(() => weeksOf(records, today), [records, today]);
  const next = list.find((spot) => !spot.closed && hasLesson(index, spot));
  const score = useScore();
  return (
    <div data-gt="learn-answer">
      <header className="gt-band gt-screen" data-gt="learn-glance">
        <div className="gt-wrap gt-front">
          <div className="gt-front__count">
            <h1 className="gt-kicker">Learn</h1>
            <TheAnswer answer={answer} />
          </div>
          <div className="gt-front__go">
            <ScoreReadout
              view={score}
              size="side"
              showBest={false}
              keysAt="line"
            />
            {next != null ? (
              <Link
                className="gt-btn gt-btn--main gt-btn--lg gt-go"
                to={lessonAddress(next.spot)}
                data-gt="next-lesson"
              >
                Practice {inSentence(next.name)}
              </Link>
            ) : (
              <ContinueReading />
            )}
          </div>
        </div>
      </header>
      <div className="gt-wrap gt-main gt-stack">
        <Spots list={list} index={index} />
        {weeks.length > 0 && (
          <>
            <Heading>Week by week</Heading>
            <WeeksChart weeks={weeks} />
          </>
        )}
        <KeysLine />
        <SettingsButton />
      </div>
    </div>
  );
}

/** The way to the keyboard, the target speed and a text of one's own, as on the practice screen. */
function SettingsButton(): ReactNode {
  const { setView } = useView(views);
  return (
    <div>
      <button
        type="button"
        className="gt-chipbtn"
        onClick={() => {
          setView("settings");
        }}
      >
        Learn settings
      </button>
    </div>
  );
}

function TheAnswer({ answer }: { readonly answer: Answer }): ReactNode {
  const [word, sym] = answerWords[answer.status];
  return (
    <div
      className={clsx(styles.say, answer.status === "early" && styles.sayLong)}
      data-gt="answer"
      data-answer={answer.status}
    >
      <p className={styles.sayWord}>
        {sym != null ? (
          <Sym name={sym} />
        ) : (
          <span className={styles.dash} aria-hidden="true" />
        )}
        {word}
      </p>
      <p className={styles.sayText}>
        {answer.status === "early" ? (
          <>
            <b>{answer.typed}</b> {answer.typed === 1 ? "verse" : "verses"}{" "}
            typed in Read on a keyboard. At <b>{answer.need}</b> there is enough
            to say whether you are getting better.
          </>
        ) : (
          <>
            <b>{answer.speed.now}</b> words a minute typing the Bible,{" "}
            <Before change={answer.speed} since={answer.baseline} />.
            <br />
            <b>{answer.accuracy.now}%</b> of keys right,{" "}
            <Before
              change={answer.accuracy}
              since={answer.speed.way === "same" ? answer.baseline : null}
              unit="%"
            />
            .
          </>
        )}
      </p>
    </div>
  );
}

const sinceWords = { "four-weeks": "four weeks ago", "first": "at the start" };

function Before({
  change: { then, way },
  since,
  unit = "",
}: {
  readonly change: Change;
  /** Null where the line above has said it. */
  readonly since: keyof typeof sinceWords | null;
  readonly unit?: string;
}): ReactNode {
  const when = since != null ? ` ${sinceWords[since]}` : "";
  return way === "same" ? (
    since != null ? (
      `the same as ${sinceWords[since]}`
    ) : (
      "the same as before"
    )
  ) : (
    <>
      {way} from{" "}
      <b>
        {then}
        {unit}
      </b>
      {when}
    </>
  );
}
