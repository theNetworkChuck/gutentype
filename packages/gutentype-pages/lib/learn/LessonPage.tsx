import { ScoreReadout, useScore } from "@gutentype/challenge";
import {
  lesson as makeLesson,
  type VerseIndex,
  type WeakSpot,
} from "@gutentype/engine";
import { BandAside, Sym } from "@gutentype/ink";
import { Progress } from "@gutentype/ink/lib/practice-kit.ts";
import { VerseLesson } from "@gutentype/lesson";
import { type Lesson } from "@keybr/lesson";
import { Controller } from "@keybr/page-practice/lib/practice/Controller.tsx";
import { LoadingProgress } from "@keybr/pages-shared";
import { type Result, useResults } from "@keybr/result";
import { clsx } from "clsx";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link } from "react-router";
import { ContinueReading } from "./ContinueReading.tsx";
import * as styles from "./Engine.module.less";
import { focusPracticeText } from "./helpers.ts";
import { inSentence } from "./progress.ts";
import { learnAddress } from "./spot-lesson.ts";
import { useStage } from "./stage.ts";
import { type VerseIndexState } from "./verse-index.ts";

/** One lesson of whole verses for one weak spot, with the reason for it beside the text (ISC-154). */
export function LessonPage({
  base,
  spot,
  verses,
}: {
  /** Keybr's lesson for this person: their settings and keyboard. */
  readonly base: Lesson;
  readonly spot: WeakSpot;
  readonly verses: VerseIndexState;
}): ReactNode {
  useStage("lesson");
  const score = useScore();
  return (
    <>
      <BandAside>
        <p className="gt-band__stats">
          <ScoreReadout view={score} size="inline" />
        </p>
      </BandAside>
      <div className="gt-wrap gt-main gt-stack" data-gt="engine-lesson">
        {verses.state === "loading" ? (
          <LoadingProgress />
        ) : verses.state === "failed" ? (
          <NoLesson>
            This lesson could not be loaded. Reload the page to try again.
          </NoLesson>
        ) : (
          <SpotLesson base={base} spot={spot} index={verses.index} />
        )}
      </div>
    </>
  );
}

function SpotLesson({
  base,
  spot,
  index,
}: {
  readonly base: Lesson;
  readonly spot: WeakSpot;
  readonly index: VerseIndex;
}): ReactNode {
  // Picked once: nothing that happens elsewhere changes the verses while they are typed.
  const [picked] = useState(() => makeLesson(index, spot));
  const make = () =>
    picked != null ? new VerseLesson(base, picked, index) : null;
  const [lesson, setLesson] = useState(make);
  const [finished, setFinished] = useState(false);
  if (lesson == null) {
    return (
      <NoLesson>
        There are not enough verses for {inSentence(spot.name)} in this
        translation. Typing on in Read is the best practice for it.
      </NoLesson>
    );
  }
  if (finished) {
    return (
      <Finished
        onAgain={() => {
          setLesson(make);
          setFinished(false);
        }}
      />
    );
  }
  return (
    <TypeVerses
      lesson={lesson}
      onFinish={() => {
        setFinished(true);
      }}
    />
  );
}

/**
 * Keybr's practice on the lesson's verses, each a text of its own, so a pause starts one verse over and not four. A
 * finished verse is one of the person's Learn results, as any lesson is; Read's rows and record never hear of it
 * (ISC-155).
 */
function TypeVerses({
  lesson,
  onFinish,
}: {
  readonly lesson: VerseLesson;
  readonly onFinish: () => void;
}): ReactNode {
  const { appendResults } = useResults();
  const progress = useMemo(
    () => new Progress(lesson.settings, lesson),
    [lesson],
  );
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    focusPracticeText(root.current);
  }, []);
  // Keybr's Controller calls the latest one, and draws again when it changes: only when a verse ends, never on a key.
  const onResult = useCallback(
    (result: Result) => {
      const done = lesson.finishVerse();
      if (result.validate()) {
        appendResults([result]);
      }
      if (done) {
        onFinish();
      }
    },
    [lesson, appendResults, onFinish],
  );
  return (
    <div ref={root}>
      <Controller progress={progress} onResult={onResult} />
    </div>
  );
}

function Finished({ onAgain }: { readonly onAgain: () => void }): ReactNode {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // The text that had the keys is gone: a screen reader goes on from here.
    heading.current?.focus();
  }, []);
  return (
    <section
      className={clsx("gt-card", styles.finished)}
      data-gt="lesson-finished"
    >
      <h2 ref={heading} tabIndex={-1}>
        <Sym name="tick" /> Lesson finished
      </h2>
      <p className="gt-lead">
        Your next chapter in Read shows whether it helped. A lesson does not
        change your score, your weak spots or your verse count.
      </p>
      <div className={styles.actions}>
        <ContinueReading />
        <button type="button" className="gt-btn gt-btn--lg" onClick={onAgain}>
          Type it again
        </button>
        <Link className="gt-btn gt-btn--lg" to={learnAddress}>
          Back to Learn
        </Link>
      </div>
    </section>
  );
}

function NoLesson({ children }: { readonly children: ReactNode }): ReactNode {
  return (
    <>
      <p className="gt-notice" data-gt="no-lesson">
        {children}
      </p>
      <div className={styles.actions}>
        <ContinueReading />
        <Link className="gt-btn gt-btn--lg" to={learnAddress}>
          Back to Learn
        </Link>
      </div>
    </>
  );
}
