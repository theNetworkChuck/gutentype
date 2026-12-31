import {
  type NextVerse,
  ProgressFailed,
  ScoreReadout,
  useBibleView,
  versePath,
} from "@gutentype/challenge";
import {
  type Doing,
  type GoalProgress,
  goalProgress,
  keptStore,
  type Mark,
  scoreWindow,
  type Stretch,
  stretch,
  type Trend,
  type TrendStatus,
  waysToType,
  type WeekGoal,
} from "@gutentype/engine";
import { readProgress } from "@gutentype/read";
import { clsx } from "clsx";
import { type ReactNode, useMemo } from "react";
import { Link } from "react-router";
import { useActivePack } from "../pack.ts";
import * as styles from "./Coach.module.less";
import { type Coach } from "./coach.ts";
import { doingOf, trendOf, useWeekGoal } from "./coach-numbers.ts";
import {
  againstUsual,
  chapterToFinish,
  dayName,
  markText,
  nextThatCounts,
  nothingYet,
  verdictWords,
} from "./coach-words.ts";
import * as own from "./CoachNote.module.less";
import { ContinueReading } from "./ContinueReading.tsx";
import { dayText, percentText, plural, speedText } from "./format.ts";

/** The band of Learn past the letters: the coach's note, with the score and one button beside it. */
export function CoachNote({ coach }: { readonly coach: Coach }): ReactNode {
  const { view, today, score } = coach;
  const { history, owner } = view;
  const goal = useWeekGoal(coach);
  const pack = useActivePack();
  const bible = useBibleView(readProgress, pack);
  const latest = useMemo(
    () => stretch(history.typings.slice(-scoreWindow)),
    [history],
  );
  const progress = useMemo(() => goalProgress(history, goal), [history, goal]);
  const way = useMemo(() => {
    const ways = waysToType(history, goal);
    return ways[ways.suggested];
  }, [history, goal]);
  const nothing = nothingYet(coach);
  const trend = trendOf(coach);
  const doing = doingOf(coach);
  return (
    <header className="gt-band gt-screen" data-gt="learn-glance">
      <div className={clsx("gt-wrap gt-front", styles.front, own.front)}>
        <div className="gt-front__count">
          <h1 className="gt-kicker">Learn</h1>
          <p className={clsx(styles.note, own.note)} data-gt="coach-note">
            {nothing ??
              (latest != null && trend != null && doing != null ? (
                <NoteText
                  latest={latest}
                  trend={trend}
                  doing={doing}
                  goal={goal}
                  progress={progress}
                  next={nextThatCounts(bible.next, pack, history, goal)}
                  today={today}
                />
              ) : (
                "Nothing to show yet."
              ))}
          </p>
          <ProgressFailed view={bible} />
        </div>
        <div className={clsx("gt-front__go", own.go)}>
          <ScoreReadout
            view={score}
            size="side"
            showBest={false}
            keysAt="line"
          />
          {/* With the note and not before it: the full note is longer, and would move the button. */}
          {view.pending ? null : bible.pending || bible.next == null ? (
            <ContinueReading />
          ) : (
            <NextChapter
              next={bible.next}
              mark={way.mark}
              onStart={() => {
                keptStore.chooseMark(owner, way.mark);
              }}
            />
          )}
        </div>
      </div>
    </header>
  );
}

/** On to the next verse to type, in the way this week's goal asks for (ISC-203). Read keeps the mark in view. */
export function NextChapter({
  next: { book, chapter, verse },
  mark,
  onStart,
}: {
  readonly next: NextVerse;
  readonly mark: Mark;
  readonly onStart: () => void;
}): ReactNode {
  return (
    <Link
      className="gt-btn gt-btn--main gt-btn--lg gt-go"
      to={versePath(book.id, chapter, verse)}
      data-gt="continue"
      onClick={onStart}
    >
      Type {book.name} {chapter} for {mark.lever}
    </Link>
  );
}

export type NoteTextProps = {
  /** The verses the score rests on: the latest 100, or as many as there are. */
  readonly latest: Stretch;
  readonly trend: Trend;
  readonly doing: Doing;
  readonly goal: WeekGoal;
  readonly progress: GoalProgress;
  /** Null while it is not known, once every verse is typed, and where it cannot count for the goal. */
  readonly next: NextVerse | null;
  /** When the page was opened. */
  readonly today: number;
};

/** Speed and accuracy now, the verdict, the latest day against the usual, and one thing to do this week. */
export function NoteText({
  latest,
  trend,
  doing,
  goal,
  progress,
  next,
  today,
}: NoteTextProps): ReactNode {
  const speed = <b>{speedText(latest.speed)}</b>;
  const right = <b>{percentText(latest.accuracy)}</b>;
  return (
    <>
      {trend.compared == null ? (
        <>
          One verse in: {speed} words a minute with {right} of keys right. That
          is your starting point.
        </>
      ) : (
        <>
          You type {speed} words a minute with {right} of keys right, from your{" "}
          {trend.all.verses > latest.verses && "latest "}
          {plural(latest.verses, "verse")}. {verdictText(trend, today)}
        </>
      )}
      {doing.todayAgainst != null &&
        ` ${
          doing.isToday
            ? "Today"
            : `The last day you typed, ${dayName(doing, today)},`
        } was ${againstUsual(doing.todayAgainst)}.`}{" "}
      {goalText(goal, progress, next)}
    </>
  );
}

function verdictText({ status, all }: Trend, today: number): string {
  const first = dayText(all.from, today);
  const said: Partial<Record<TrendStatus, string>> = {
    flat: "That is flat",
    better: "That is better",
    slipping: "That is slipping",
  };
  return `${said[status] ?? verdictWords[status].word} ${
    all.days === 1 ? "so far" : `since ${first}`
  }.`;
}

function goalText(
  goal: WeekGoal,
  { week, met, done }: GoalProgress,
  next: NextVerse | null,
): string {
  const what =
    chapterToFinish(goal, done, next) ??
    (goal.chapters === 1 ? "one chapter" : `${goal.chapters} chapters`);
  const chapters = `${what} at ${markText(goal.mark)}`;
  if (done) return `This week’s goal is met: ${chapters}.`;
  const todo = `This week, do one thing: finish ${chapters}.`;
  if (week.length === 0) return todo;
  const tried =
    week.length === 1
      ? `This week’s one chapter ${met === 0 ? "has not made it yet" : "made it"}.`
      : met === 0
        ? `None of this week’s ${week.length} made it yet.`
        : `${met} of this week’s ${week.length} made it so far.`;
  return `${todo} ${tried}`;
}
