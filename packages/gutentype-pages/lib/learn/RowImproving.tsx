import {
  bests,
  finishedChapters,
  type History,
  newBests,
  rolling,
  type Stretch,
  type Trend,
} from "@gutentype/engine";
import { Sym } from "@gutentype/ink";
import { type ReactNode, useMemo } from "react";
import { Bests } from "./Bests.tsx";
import { ChaptersTable } from "./ChaptersTable.tsx";
import { type Coach, type RowProps } from "./coach.ts";
import { trendOf } from "./coach-numbers.ts";
import { nothingYet, verdictWords } from "./coach-words.ts";
import { CoachRow } from "./CoachRow.tsx";
import {
  countText,
  dayText,
  percentText,
  plural,
  speedText,
  verseText,
  wpmOf,
} from "./format.ts";
import { HistoryChart } from "./HistoryChart.tsx";
import * as styles from "./RowImproving.module.less";

export function RowImproving({ coach, open, onToggle }: RowProps): ReactNode {
  const trend = trendOf(coach);
  const nothing =
    nothingYet(coach) ?? (trend == null ? "Nothing to show yet." : null);
  return (
    <CoachRow
      row="chart"
      line={nothing ?? <VerdictLine trend={trend!} />}
      open={open}
      onToggle={onToggle}
    >
      {nothing != null ? (
        <p>{nothing}</p>
      ) : (
        <>
          <Verdict
            trend={trend!}
            history={coach.view.history}
            today={coach.today}
          />
          <Improving coach={coach} />
        </>
      )}
    </CoachRow>
  );
}

/** Worked out only once the row is open. */
function Improving({
  coach: {
    view: { history },
    today,
  },
}: {
  readonly coach: Coach;
}): ReactNode {
  const { tens, hundreds, marks, found } = useMemo(
    () => ({
      tens: rolling(history, 10),
      hundreds: rolling(history, 100),
      marks: newBests(history),
      found: bests(history),
    }),
    [history],
  );
  const chapters = useMemo(() => finishedChapters(history), [history]);
  if (found == null) return null;
  return (
    <>
      <HistoryChart
        history={history}
        tens={tens}
        hundreds={hundreds}
        marks={marks}
        best={found.verse}
        today={today}
      />
      <Bests bests={found} verses={history.typings.length} today={today} />
      <ChaptersTable chapters={chapters} today={today} />
    </>
  );
}

function VerdictSym({
  trend: { status },
}: {
  readonly trend: Trend;
}): ReactNode {
  const { sym } = verdictWords[status];
  return sym == null ? (
    <span className={styles.dash} aria-hidden="true" />
  ) : (
    <Sym name={sym} />
  );
}

/** `Flat, over 530 verses`, with its shape. */
export function VerdictLine({ trend }: { readonly trend: Trend }): ReactNode {
  return (
    <span className={styles.line}>
      <VerdictSym trend={trend} />
      <span>
        {verdictWords[trend.status].word},{" "}
        {trend.compared == null ? "from" : "over"}{" "}
        {plural(trend.all.verses, "verse")}
      </span>
    </span>
  );
}

/** The verdict since the first day, the numbers behind it, and how much typing it rests on (ISC-182, ISC-183). */
export function Verdict({
  trend,
  history: { typings, withoutRecord },
  today,
}: {
  readonly trend: Trend;
  readonly history: History;
  readonly today: number;
}): ReactNode {
  const { all, now, compared, status } = trend;
  const ran = `ran at ${speedText(now.speed)} words a minute with ${percentText(now.accuracy)} of keys right.`;
  return (
    <div className={styles.verdict} data-gt="verdict">
      <p className={styles.word}>
        <VerdictSym trend={trend} />
        {verdictWords[status].word}
      </p>
      <p className={styles.said}>
        {compared == null
          ? `Your first verse ${ran} The next one is measured against it.`
          : `Your latest ${now.verses === 1 ? "verse" : plural(now.verses, "verse")} ${ran} ${beforeText(compared.before)}`}
      </p>
      <p className={styles.rests}>
        {compared == null
          ? `Rests on 1 verse, ${verseText(typings[0])}.`
          : `Rests on ${plural(all.verses, "verse")} over ${plural(all.days, "day")}, since ${dayText(all.from, today)}.${leastText(compared.speed.least)}`}
        {withoutRecord > 0 && ` ${unrecorded(withoutRecord, all.verses)}`}
      </p>
    </div>
  );
}

const beforeText = ({ verses, speed, accuracy }: Stretch): string =>
  `The ${verses === 1 ? "one" : countText(verses)} before: ${speedText(speed)} words a minute and ${percentText(accuracy)} of keys right.`;

/** How small a change would not show yet. Nothing where one verse stands against another and there is no swing yet. */
function leastText(least: number): string {
  const words = Math.ceil(wpmOf(least));
  return words > 0 && Number.isFinite(words)
    ? ` Your verses swing so much that a change under ${plural(words, "word")} a minute would not show yet.`
    : "";
}

/** A verse row alone cannot say how it was typed (ISC-181). */
function unrecorded(count: number, verses: number): string {
  const which =
    count < verses
      ? `${countText(count)} of them`
      : count === 1
        ? "it"
        : "them";
  return `This browser has no keystrokes for ${which}, so ${
    count === 1 ? "it counts" : "they count"
  } as typed on a keyboard.`;
}
