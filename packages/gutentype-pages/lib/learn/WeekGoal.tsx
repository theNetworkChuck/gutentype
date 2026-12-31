import { type NextVerse, useBibleView } from "@gutentype/challenge";
import {
  asShown,
  type GoalProgress,
  goalProgress,
  type KeptStore,
  keptStore,
  type Lever,
  type Mark,
  type Pair,
  stretch,
  typingsIn,
  type WeekGoal as Goal,
  weekGoal,
  weekOf,
} from "@gutentype/engine";
import { Sym } from "@gutentype/ink";
import { readProgress } from "@gutentype/read";
import {
  type ReactNode,
  useEffect,
  useMemo,
  useSyncExternalStore,
} from "react";
import { type Coach } from "./coach.ts";
import { chapterToFinish, nextThatCounts } from "./coach-words.ts";
import {
  type ChapterPlace,
  chapterText,
  percentText,
  plural,
  speedText,
} from "./format.ts";
import * as styles from "./Ways.module.less";
import * as work from "./Work.module.less";

/**
 * This week's goal, worked out once and kept for the week (ISC-202). It is kept only when everything has answered: from
 * a part of the verses it could be another goal than the account's other browsers have. Null until there is something.
 */
export function useWeekGoal(
  { view, today }: Pick<Coach, "view" | "today">,
  store: KeptStore = keptStore,
): Goal | null {
  const { owner, rows, history, pending, complete } = view;
  const week = weekOf(today);
  const read = () => store.goal(owner, week);
  const kept = useSyncExternalStore(store.subscribe, read, read);
  const { facts } = history;
  const worked = useMemo(
    () => (kept != null || pending ? null : weekGoal(rows, facts, today)),
    [kept, pending, rows, facts, today],
  );
  useEffect(() => {
    if (complete && worked != null) store.keepGoal(owner, worked);
  }, [complete, worked, store, owner]);
  return kept ?? worked;
}

/** `98%`, `98.5%`, `101.3 words a minute`: the mark as the engine compares it, to one decimal. */
export const markNumber = ({ lever, at }: Mark): string =>
  lever === "accuracy"
    ? `${asShown(lever, at)}%`
    : `${asShown(lever, at)} words a minute`;

/** `98% right or better`, `faster than 101.3 words a minute`. */
export const markText = (mark: Mark): string =>
  mark.lever === "accuracy"
    ? `${mark.above ? "more than " : ""}${markNumber(mark)} right${mark.above ? "" : " or better"}`
    : mark.above
      ? `faster than ${markNumber(mark)}`
      : `${markNumber(mark)} or faster`;

const numberText = (lever: Lever, numbers: Pair): string =>
  lever === "accuracy"
    ? `${percentText(numbers.accuracy)} right`
    : `${speedText(numbers.speed)} words a minute`;

/** What the page tells of a person who has not finished a chapter yet. */
type SoFar = { readonly chapter: ChapterPlace; readonly numbers: Pair };

export function WeekGoal({
  coach: { view, lesson },
  goal,
}: {
  readonly coach: Pick<Coach, "view" | "lesson">;
  readonly goal: Goal;
}): ReactNode {
  const { history } = view;
  const { pack } = lesson.corpus;
  const { next } = useBibleView(readProgress, pack);
  const progress = useMemo(() => goalProgress(history, goal), [history, goal]);
  const soFar = useMemo((): SoFar | null => {
    const chapter = history.typings.at(-1);
    const numbers = chapter && stretch(typingsIn(history, chapter));
    return chapter && numbers ? { chapter, numbers } : null;
  }, [history]);
  return (
    <GoalCard
      goal={goal}
      progress={progress}
      soFar={soFar}
      next={nextThatCounts(next, pack, history, goal)}
    />
  );
}

/** How many of the chapters that made it are named. */
const named = 5;

/** One goal, how the week is going, and how often it was done before. It never comments on a week that missed it. */
export function GoalCard({
  goal,
  progress: { week, met, done, ever, finished },
  soFar,
  next,
}: {
  readonly goal: Goal;
  readonly progress: GoalProgress;
  readonly soFar: SoFar | null;
  /** Null while it is not known, once every verse is typed, and where it cannot count for the goal. */
  readonly next: NextVerse | null;
}): ReactNode {
  const { mark, chapters } = goal;
  const latest = ever.slice(-named).map(chapterText);
  return (
    <section className={styles.part} data-gt="week-goal">
      <h3>This week’s goal</h3>
      <p className={work.plain}>
        Finish{" "}
        {chapterToFinish(goal, done, next) ?? plural(chapters, "chapter")} at{" "}
        {markText(mark)}.
      </p>
      <p className={styles.boxes} data-gt="week-goal-met">
        {Array.from({ length: chapters }, (_, i) => (
          <i key={i} data-on={i < met || undefined}>
            {i < met && <Sym name="tick" />}
          </i>
        ))}
        <span>
          {Math.min(met, chapters)} of {chapters},{" "}
          {done ? "done for this week" : "until Sunday"}
        </span>
      </p>
      {week.length > 0 ? (
        <>
          <p className={work.small}>
            Finished this week: {plural(week.length, "chapter")}, {met} at the
            mark.
          </p>
          <ul className={styles.chapters} data-gt="week-goal-chapters">
            {week.map(({ chapter, met }) => (
              <li
                key={`${chapter.pack}/${chapter.book}/${chapter.chapter}`}
                data-met={met}
              >
                <Sym name={met ? "tick" : "ring"} />
                <span>
                  <b>{chapterText(chapter)}</b>,{" "}
                  {numberText(mark.lever, chapter)}:{" "}
                  {met ? "made it" : "under the mark"}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className={work.small}>No chapter finished yet this week.</p>
      )}
      {finished > 0 ? (
        <p className={work.small} data-gt="week-goal-ever">
          {ever.length > 0
            ? `You have done it ${plural(ever.length, "time")} in ${plural(finished, "chapter")}${ever.length > named ? ", most recently" : ":"} ${listed(latest)}.`
            : `You have finished ${plural(finished, "chapter")} so far, none at this mark yet.`}
        </p>
      ) : (
        soFar && (
          <p className={work.small}>
            So far {chapterText(soFar.chapter)} is at{" "}
            {numberText(mark.lever, soFar.numbers)}.
          </p>
        )
      )}
    </section>
  );
}

const listed = (names: readonly string[]): string =>
  names.length < 2
    ? names.join("")
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
