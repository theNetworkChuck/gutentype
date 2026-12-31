import { type Doing, type Stretch, type Way } from "@gutentype/engine";
import { type ReactNode } from "react";
import { type RowProps } from "./coach.ts";
import { doingOf } from "./coach-numbers.ts";
import {
  againstUsual,
  dayName,
  nothingYet,
  rightWords,
  speedWords,
  weekRightWords,
  weekSpeedWords,
} from "./coach-words.ts";
import { CoachRow } from "./CoachRow.tsx";
import {
  dayText,
  missedText,
  percentText,
  plural,
  speedText,
} from "./format.ts";
import * as styles from "./RowDoing.module.less";
import { WayMark } from "./WayMark.tsx";

export function RowDoing({ coach, open, onToggle }: RowProps): ReactNode {
  const doing = doingOf(coach);
  const nothing =
    nothingYet(coach) ?? (doing == null ? "Nothing to show yet." : null);
  return (
    <CoachRow
      row="now"
      line={nothing ?? doingLine(doing!, coach.today)}
      open={open}
      onToggle={onToggle}
    >
      {nothing != null ? (
        <p>{nothing}</p>
      ) : (
        <DoingTable doing={doing!} today={coach.today} />
      )}
    </CoachRow>
  );
}

/** `Today: 91.2 a minute, 96.4% right` */
export const doingLine = (doing: Doing, today: number): string =>
  `${dayName(doing, today)}: ${speedText(doing.today.speed)} a minute, ${percentText(doing.today.accuracy)} right`;

/** The latest day and the 7 days that end with it, each against everything before it (ISC-185). */
export function DoingTable({
  doing,
  today,
}: {
  readonly doing: Doing;
  readonly today: number;
}): ReactNode {
  const { isToday, todayAgainst, week, weekAgainst, usual } = doing;
  const day = dayName(doing, today);
  const heads: readonly (readonly [string, string])[] = [
    [day, plural(doing.today.verses, "verse")],
    [
      isToday ? "Last 7 days" : `7 days to ${day}`,
      plural(week.verses, "verse"),
    ],
    [
      "Your usual",
      plural(usual.verses, "verse") +
        (todayAgainst == null ? "" : ` before ${isToday ? "today" : day}`),
    ],
  ];
  const line = (
    name: string,
    text: (numbers: Stretch) => string,
    words: Readonly<Record<Way, string>>,
    weekWords: Readonly<Record<Way, (was: string) => string>>,
    of: "speed" | "accuracy",
  ) => (
    <tr>
      <th scope="row">{name}</th>
      {[
        [doing.today, todayAgainst] as const,
        [week, weekAgainst] as const,
        [usual, null] as const,
      ].map(([numbers, against], i) => (
        <td key={i}>
          <span className={styles.of} data-gt="doing-of">
            {heads[i][0]}, {heads[i][1]}
          </span>
          <b>{text(numbers)}</b>
          {i === 2 ? null : against != null ? (
            <WayMark direction={against[of].way}>
              {i === 1
                ? weekWords[against[of].way](text(against.before))
                : words[against[of].way]}
            </WayMark>
          ) : (
            <span className={styles.none}>nothing before it yet</span>
          )}
        </td>
      ))}
    </tr>
  );
  return (
    <>
      <p className={styles.said} data-gt="doing-said">
        {doingText(doing, today)}
      </p>
      <table className={styles.doing} data-gt="doing">
        <thead>
          <tr>
            <td />
            {heads.map(([name, verses]) => (
              <th key={name} scope="col">
                <b>{name}</b>
                {verses}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {line(
            "Words a minute",
            (n) => speedText(n.speed),
            speedWords,
            weekSpeedWords,
            "speed",
          )}
          {line(
            "Keys right",
            (n) => percentText(n.accuracy),
            rightWords,
            weekRightWords,
            "accuracy",
          )}
        </tbody>
      </table>
    </>
  );
}

function doingText(
  { today: latest, isToday, todayAgainst, usual }: Doing,
  now: number,
): string {
  const day = dayText(latest.to, now);
  const missed = `about ${missedText(latest.accuracy)} missed keys in every 100`;
  if (todayAgainst == null) {
    const first = isToday
      ? "Today is your first day, so today is your usual"
      : `${day} is your only day so far, so it is your usual`;
    return `${first}: ${missed}.`;
  }
  const said = `${isToday ? "Today" : `On ${day}`} you typed ${againstUsual(todayAgainst)}`;
  return `${said}: ${missed}. You usually miss ${missedText(usual.accuracy)}.`;
}
