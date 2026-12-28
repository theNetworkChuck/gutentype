import {
  type AccountDays,
  askAgain,
  type DaysStore,
  daysStore,
  type DaysView,
  goalCopy,
  type KnownDays,
  streak,
  useDays,
  useKnownDays,
} from "@gutentype/challenge";
import { Heading, Sym } from "@gutentype/ink";
import { usePageData } from "@keybr/pages-shared";
import { numberProp, useSettings } from "@keybr/settings";
import { type KeyboardEvent, type ReactNode, useRef, useState } from "react";
import { calendar, type CalendarDay, type DayState } from "./calendar.ts";
import * as styles from "./streak.module.less";
import { dayLabel, dayMinutes, dayNumber, streakCopy } from "./streak-copy.ts";

const propDailyGoal = numberProp("lesson.dailyGoal", 30, { min: 0, max: 120 });

/** The goal is Keybr's setting; the store does not know it in a browser where nobody has typed yet. */
function useGoal({ goal }: DaysView): number {
  const { settings } = useSettings();
  return goal ?? settings.get(propDailyGoal);
}

/** The days of the last twelve weeks beside the three streak numbers (ISC-107). */
export function StreakSection({
  store = daysStore,
  account,
}: {
  readonly store?: DaysStore;
  readonly account?: AccountDays;
}): ReactNode {
  const { user } = usePageData();
  const view = useDays(store);
  const known = useKnownDays(view, user?.id ?? null, account);
  const goal = useGoal(view);
  return (
    <section className="gt-stack" data-gt="streak">
      <Heading>{streakCopy.title}</Heading>
      {view.moved && !known.signedOut && user != null && (
        <div className={styles.notice} role="status">
          <p className="gt-notice">{goalCopy.moved(user.email)}</p>
          <LoadAgain />
        </div>
      )}
      {known.signedOut && (
        <div className={styles.notice} role="status">
          <p className="gt-notice">{streakCopy.signedOut}</p>
          <LoadAgain />
        </div>
      )}
      {!view.moved && known.state === "unknown" && !known.signedOut && user && (
        <div className={styles.notice} role="status">
          <p className="gt-notice">{streakCopy.notRead}</p>
          <button
            type="button"
            className="gt-btn"
            onClick={() => {
              void askAgain(user.id, store, account);
            }}
          >
            {streakCopy.askAgain}
          </button>
        </div>
      )}
      {view.temporary && (
        <p className="gt-notice" role="status">
          {streakCopy.temporary}
        </p>
      )}
      <div className={styles.streak}>
        <Calendar known={known} goal={goal} />
        <Numbers known={known} goal={goal} />
      </div>
    </section>
  );
}

function LoadAgain(): ReactNode {
  return (
    <button
      type="button"
      className="gt-btn"
      onClick={() => {
        window.location.reload();
      }}
    >
      {goalCopy.reload}
    </button>
  );
}

function Numbers({
  known: { days, state },
  goal,
}: {
  readonly known: KnownDays;
  readonly goal: number;
}): ReactNode {
  if (goal === 0) {
    return state !== "known" ? null : (
      <p className="gt-hint">{streakCopy.goalOff}</p>
    );
  }
  const { current, longest, total } = streak(days, goal);
  const rows = [
    ["current", streakCopy.current, current, streakCopy.days(current)],
    ["longest", streakCopy.longest, longest, streakCopy.days(longest)],
    ["total", streakCopy.total, total, streakCopy.inTotal],
  ] as const;
  return (
    <dl className={styles.numbers} aria-busy={state === "reading" || undefined}>
      {rows.map(([id, name, count, unit]) => (
        <div key={id}>
          <dt>{name}</dt>
          <dd data-gt-streak={state === "known" ? id : undefined}>
            {state === "reading" ? (
              <span className="gt-wait">{streakCopy.loading}</span>
            ) : state === "unknown" ? (
              streakCopy.unknown
            ) : (
              <>
                <b>{count}</b> {unit}
              </>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

const mark: Record<DayState, ReactNode> = {
  met: <Sym name="tick" />,
  short: <Sym name="half" />,
  none: <span className={styles.dash} aria-hidden="true" />,
};

const steps: Readonly<Record<string, number>> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
};

/**
 * A grid of days with one Tab stop, today at first; the arrow keys, Home and End go from there. The day the focus or
 * the pointer came to last is written out below the grid, which is where a phone shows its minutes.
 */
function Calendar({
  known: { days, state },
  goal,
}: {
  readonly known: KnownDays;
  readonly goal: number;
}): ReactNode {
  const grid = useRef<HTMLDivElement>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const [shown, setShown] = useState<string | null>(null);
  const weeks = calendar(days, goal);
  const all = weeks.flat().filter(({ state }) => state != null);
  const active =
    all.find(({ date }) => date === focused) ?? all.find(({ today }) => today)!;
  const written = all.find(({ date }) => date === shown) ?? active;

  const focusOn = ({ date }: CalendarDay) => {
    setFocused(date);
    setShown(date);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const at = all.indexOf(active);
    const row = at - (at % 7);
    const to =
      event.key === "Home"
        ? row
        : event.key === "End"
          ? Math.min(row + 6, all.length - 1)
          : at + (steps[event.key] ?? Number.NaN);
    if (Number.isNaN(to)) return;
    event.preventDefault();
    const day = all[to];
    if (day == null) return;
    focusOn(day);
    grid.current
      ?.querySelector<HTMLElement>(`[data-date="${day.date}"]`)
      ?.focus();
  };

  const cell = (day: CalendarDay, first: boolean) => {
    const number = <span>{dayNumber(day, first)}</span>;
    if (day.state == null || state !== "known") {
      return (
        <div
          key={day.date}
          className={styles.day}
          role="gridcell"
          data-day="off"
          data-today={day.today || undefined}
        >
          {number}
        </div>
      );
    }
    return (
      <div
        key={day.date}
        className={styles.day}
        role="gridcell"
        tabIndex={day === active ? 0 : -1}
        aria-label={dayLabel(day, goal)}
        aria-current={day.today ? "date" : undefined}
        data-date={day.date}
        data-day={day.state}
        data-minutes={day.minutes}
        data-today={day.today || undefined}
        onFocus={() => {
          focusOn(day);
        }}
        onPointerEnter={() => {
          setShown(day.date);
        }}
      >
        {number}
        {mark[day.state]}
        <small>{dayMinutes(day)}</small>
      </div>
    );
  };

  return (
    <div className={styles.side}>
      {/* As the site's charts: time runs from left to right, and so do the arrow keys. */}
      <div
        ref={grid}
        className={styles.calendar}
        dir="ltr"
        role="grid"
        aria-label={streakCopy.calendar}
        aria-busy={state === "reading" || undefined}
        data-gt="calendar"
        onKeyDown={onKeyDown}
      >
        <div className={styles.week} role="row">
          {streakCopy.weekdays.map((name) => (
            <span key={name} className={styles.weekday} role="columnheader">
              {name}
            </span>
          ))}
        </div>
        {weeks.map((week, i) => (
          <div key={week[0].date} className={styles.week} role="row">
            {week.map((day, j) => cell(day, i + j === 0))}
          </div>
        ))}
      </div>
      {/* A screen reader has just heard it from the day itself. */}
      <p className={styles.words} aria-hidden="true" data-gt="calendar-day">
        <span>
          {state === "reading"
            ? streakCopy.loading
            : state === "unknown"
              ? streakCopy.unknown
              : dayLabel(written, goal)}
        </span>
        <span className={styles.keys}>{streakCopy.keys}</span>
      </p>
      <ul className="gt-legend">
        <li>
          {mark.met}
          {streakCopy.met}
        </li>
        <li>
          {mark.short}
          {goal === 0 ? streakCopy.typed : streakCopy.short}
        </li>
        <li>
          {mark.none}
          {streakCopy.none}
        </li>
      </ul>
    </div>
  );
}

/** The streak as the band says it; nothing while it is not known, or with the goal off. */
export function DayStreak(): ReactNode {
  const { user } = usePageData();
  const view = useDays();
  const { state, days } = useKnownDays(view, user?.id ?? null);
  const goal = useGoal(view);
  if (state !== "known" || goal === 0) return null;
  return (
    <>
      <br />
      <b>{streak(days, goal).current}</b> {streakCopy.dayStreak}
    </>
  );
}
