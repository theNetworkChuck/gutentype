import { Pack } from "@gutentype/content";
import { type IndexedVerse, occurrences, type Spot } from "@gutentype/engine";
import { fraction, Sym, TypingScreen } from "@gutentype/ink";
import { names } from "@gutentype/ink/lib/practice-kit.ts";
import { type VerseLesson } from "@gutentype/lesson";
import * as styles from "@gutentype/pages/lib/learn/Engine.module.less";
import {
  inSentence,
  percent,
  timesWords,
  wpm,
} from "@gutentype/pages/lib/learn/progress.ts";
import { clsx } from "clsx";
import { memo, type ReactNode, useMemo } from "react";

/**
 * A lesson of whole verses: the typed ones over the typing screen, the ones to come under it, and why they were picked
 * beside them (ISC-154). Drawn on every key, so what a key does not change is memoized. Nothing here takes the eye off
 * the text: Escape starts the verse over and Ctrl + Right Arrow takes another first, as on Keybr's lesson.
 */
export function VerseLessonLayout({
  lesson,
  at,
  foot,
  children,
}: {
  readonly lesson: VerseLesson;
  /** The place of the verse on the screen, `lesson.at`: what it means that anything here changed. */
  readonly at: number;
  readonly foot: ReactNode;
  readonly children: ReactNode;
}): ReactNode {
  const { verses } = lesson.engine;
  // No lesson number: Learn keeps one result for each verse and not which lesson it was of, so one lesson typed to its
  // end and two left halfway are the same four results, and any count of lessons could be wrong.
  const meta = useMemo(
    () =>
      [
        <b key="verse">{verseName(lesson, verses[at])}</b>,
        `Verse ${at + 1} of ${verses.length}`,
      ] as const,
    [lesson, verses, at],
  );
  return (
    <div className={styles.lesson}>
      <div>
        <Verses lesson={lesson} at={at} typed={true} />
        <TypingScreen id={names.textInput} meta={meta} foot={foot}>
          {children}
        </TypingScreen>
        <Verses lesson={lesson} at={at} typed={false} />
      </div>
      <WhyThisLesson lesson={lesson} />
    </div>
  );
}

const verseName = (
  { engine }: VerseLesson,
  { book, chapter, verse }: IndexedVerse,
): string =>
  `${Pack.ALL.get(engine.pack).book(book)?.name ?? book} ${chapter}:${verse}`;

const Verses = memo(function Verses({
  lesson,
  at,
  typed,
}: {
  readonly lesson: VerseLesson;
  readonly at: number;
  /** The typed ones, or the ones to come. */
  readonly typed: boolean;
}): ReactNode {
  const list = lesson.engine.verses.filter(
    (_, i) => i !== at && lesson.isTyped(i) === typed,
  );
  if (list.length === 0) return null;
  return (
    <ol
      className={clsx(styles.verses, typed && styles.typed)}
      aria-label={typed ? "Typed" : "Still to type"}
      data-gt={typed ? "lesson-typed" : "lesson-to-type"}
    >
      {list.map((verse) => {
        const name = verseName(lesson, verse);
        return (
          <li key={name}>
            <small>
              {typed && <Sym name="tick" />}
              {name}
            </small>
            <p>
              <Marked text={verse.text} spot={lesson.engine.spot.spot} />
            </p>
          </li>
        );
      })}
    </ol>
  );
});

/** A verse with a box around every place the weak spot comes in it. */
function Marked({
  text,
  spot,
}: {
  readonly text: string;
  readonly spot: Spot;
}): ReactNode {
  const parts: ReactNode[] = [];
  let done = 0;
  for (const [start, end] of occurrences(text, spot)) {
    parts.push(
      text.slice(done, start),
      <mark key={start}>{text.slice(start, end)}</mark>,
    );
    done = end;
  }
  parts.push(text.slice(done));
  return parts;
}

/** The weak spot, and what the record of Read showed: its speed and its misses beside the person's own average. */
const WhyThisLesson = memo(function WhyThisLesson({
  lesson: { engine, occurrences, timesAsOften },
}: {
  readonly lesson: VerseLesson;
}): ReactNode {
  const { name, now, average } = engine.spot;
  return (
    <aside
      className={styles.why}
      aria-label="Why this lesson"
      data-gt="lesson-reason"
    >
      <h2>This lesson is for {inSentence(name)}</h2>
      <Compare
        name="Your words a minute"
        here={wpm(now.speed)}
        average={wpm(average.speed)}
      />
      <Compare
        name="Your missed keys"
        here={percent(now.missRate)}
        average={percent(average.missRate)}
        unit="%"
      />
      {occurrences > 0 && (
        <p>
          These {engine.verses.length} verses have it <b>{occurrences}</b> times
          {timesAsOften != null && (
            <>
              , about <b>{timesWords(timesAsOften)}</b> times as often as the
              rest of the Bible
            </>
          )}
          .
        </p>
      )}
    </aside>
  );
});

function Compare({
  name,
  here,
  average,
  unit = "",
}: {
  readonly name: string;
  readonly here: number;
  readonly average: number;
  readonly unit?: string;
}): ReactNode {
  const most = Math.max(here, average, 1) * 1.1;
  const row = (label: string, value: number, className?: string) => (
    <div>
      <span>{label}</span>
      <span className={clsx("gt-goal__bar", className)} aria-hidden="true">
        <i style={fraction(value / most)} />
      </span>
      <b>
        {value}
        {unit}
      </b>
    </div>
  );
  return (
    <div className={styles.compare}>
      <p>{name}</p>
      {row("Here", here)}
      {row("Average", average, styles.average)}
    </div>
  );
}
