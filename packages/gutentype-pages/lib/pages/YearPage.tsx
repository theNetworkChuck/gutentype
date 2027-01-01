import {
  type BibleView,
  dateOfDay,
  DayButton,
  DayParts,
  type DayStanding,
  dayToday,
  localDate,
  partPath,
  ProgressFailed,
  useBibleView,
  yearCopy,
  yearDays,
  yearStanding,
} from "@gutentype/challenge";
import { gutentypeProps } from "@gutentype/content";
import { BandAside, Heading, PageName, Sym } from "@gutentype/ink";
import { readProgress } from "@gutentype/read";
import { useSettings } from "@keybr/settings";
import { clsx } from "clsx";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { useActivePack } from "../pack.ts";
import * as styles from "./YearPage.module.less";

/** `/year`: Bible in a Year, to join, to go on with today, and all its days (ISC-217, ISC-218, ISC-220). */
export function YearPage(): ReactNode {
  const { settings, updateSettings } = useSettings();
  const view = useBibleView(readProgress, useActivePack());
  const setStart = (start: string) => {
    updateSettings(settings.set(gutentypeProps.year, start));
  };
  return (
    <YearView
      view={view}
      start={settings.get(gutentypeProps.year)}
      onJoin={() => {
        setStart(localDate());
      }}
      onLeave={() => {
        setStart("");
      }}
    />
  );
}

export function YearView({
  view,
  start,
  onJoin,
  onLeave,
}: {
  readonly view: BibleView;
  readonly start: string;
  readonly onJoin: () => void;
  readonly onLeave: () => void;
}): ReactNode {
  const { pack } = view.count;
  const marks = view.typed ?? null;
  const days = useMemo(() => yearStanding(pack, marks), [pack, marks]);
  const today = dayToday(start);
  const known = marks != null;
  const done = days.filter(({ next }) => next == null).length;
  return (
    <div
      className="gt-wrap gt-main gt-stack"
      data-gt="year"
      data-joined={today != null ? "yes" : "no"}
    >
      <PageName>{yearCopy.title}</PageName>
      <BandAside>
        {today == null ? (
          <button
            type="button"
            className="gt-btn gt-btn--main gt-btn--lg"
            data-gt="year-join"
            onClick={onJoin}
          >
            {yearCopy.join}
          </button>
        ) : (
          <p className="gt-band__stats">
            <b>{yearCopy.day(Math.min(today, yearDays))}</b>
            <br />
            {known ? yearCopy.daysDone(done, yearDays) : "\u00a0"}
          </p>
        )}
      </BandAside>
      <ProgressFailed view={view} />
      {today == null ? (
        <div className="gt-stack">
          <p className="gt-lead">{yearCopy.offer}</p>
          <p className="gt-lead">{yearCopy.optional}</p>
        </div>
      ) : (
        <Today view={view} days={days} start={start} today={today} />
      )}
      <Plan days={days} start={start} today={today} known={known} />
      {today != null && <Leave onLeave={onLeave} />}
    </div>
  );
}

const shownOpen = 6;

function Today({
  view,
  days,
  start,
  today,
}: {
  readonly view: BibleView;
  readonly days: readonly DayStanding[];
  readonly start: string;
  readonly today: number;
}): ReactNode {
  const known = view.typed != null;
  const standing = days[Math.min(today, yearDays) - 1];
  const open = known
    ? days.slice(0, standing.day - 1).filter(({ next }) => next != null)
    : [];
  const allDone = known && days.every(({ next }) => next == null);
  return (
    <section className="gt-stack">
      <Heading label={longDate(dateOfDay(start, standing.day))}>
        {allDone ? yearCopy.allDone : yearCopy.dayOf(standing.day, yearDays)}
      </Heading>
      <div className="gt-year gt-card" data-gt="year-today">
        <div className="gt-year__text">
          <DayParts standing={standing} known={known} />
        </div>
        <div className="gt-year__go">
          {known && standing.next == null ? (
            <p className="gt-year__done">
              <Sym name="tick" /> {yearCopy.dayDone(standing.day)}
            </p>
          ) : (
            <DayButton standing={standing} view={view} />
          )}
        </div>
      </div>
      {open.length > 0 && (
        <p className={styles.open} data-gt="year-open">
          <span>{yearCopy.open}:</span>
          {open.slice(0, shownOpen).map(({ day, next }) => (
            <Link key={day} className="gt-chipbtn" to={partPath(next!)}>
              {yearCopy.day(day)}
            </Link>
          ))}
          {open.length > shownOpen && (
            <span>{yearCopy.more(open.length - shownOpen)}</span>
          )}
        </p>
      )}
    </section>
  );
}

/** All the days in a box of its own height that opens at today, so the page stays short. */
function Plan({
  days,
  start,
  today,
  known,
}: {
  readonly days: readonly DayStanding[];
  readonly start: string;
  readonly today: number | null;
  readonly known: boolean;
}): ReactNode {
  const box = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const list = box.current!;
    const row = list.querySelector<HTMLElement>("[aria-current]");
    if (row == null) {
      list.scrollTop = 0;
    } else {
      const { top } = list.getBoundingClientRect();
      list.scrollTop += row.getBoundingClientRect().top - top - 60;
    }
  }, [today]);
  return (
    <section className="gt-stack">
      <div className="gt-row">
        <Heading>{yearCopy.plan}</Heading>
        {known && (
          <ul className="gt-legend">
            {(["done", "work", "new"] as const).map((mark) => (
              <li key={mark}>
                <Sym name={symOf[mark]} />
                {yearCopy.mark[mark]}
              </li>
            ))}
          </ul>
        )}
      </div>
      <ol
        ref={box}
        className={clsx("gt-card gt-card--plain", styles.plan)}
        tabIndex={0}
        aria-label={yearCopy.plan}
        data-gt="year-plan"
      >
        {days.map((standing) => (
          <li
            key={standing.day}
            aria-current={standing.day === today ? "date" : undefined}
            data-day={standing.day}
            data-mark={known ? standing.mark : undefined}
          >
            <span className={styles.mark}>
              {known && (
                <>
                  <Sym name={symOf[standing.mark]} />
                  <span className="gt-sr">{yearCopy.mark[standing.mark]}</span>
                </>
              )}
            </span>
            <b>{yearCopy.day(standing.day)}</b>
            <small>
              {today != null && shortDate(dateOfDay(start, standing.day))}
            </small>
            <span className={styles.parts}>
              {standing.parts.map((part) => (
                <Link key={part.name} to={partPath(part)}>
                  {part.name}
                </Link>
              ))}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

const symOf = { done: "tick", work: "half", new: "ring" } as const;

function Leave({ onLeave }: { readonly onLeave: () => void }): ReactNode {
  const [asked, setAsked] = useState(false);
  return asked ? (
    <div className={styles.leave} role="group" aria-label={yearCopy.leave}>
      <p className="gt-hint">{yearCopy.leaveAsk}</p>
      <button type="button" className="gt-btn" onClick={onLeave}>
        {yearCopy.leaveYes}
      </button>
      <button
        type="button"
        className="gt-btn"
        onClick={() => {
          setAsked(false);
        }}
      >
        {yearCopy.leaveNo}
      </button>
    </div>
  ) : (
    <div className={styles.leave}>
      <button
        type="button"
        className="gt-chipbtn"
        onClick={() => {
          setAsked(true);
        }}
      >
        {yearCopy.leave}
      </button>
    </div>
  );
}

// The dates are calendar dates, so they are read and written at UTC midnight, whatever the time zone.
const format = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat("en-US", {
    ...options,
    timeZone: "UTC",
  });
  return (date: string) => formatter.format(new Date(date));
};
const longDate = format({ weekday: "long", month: "long", day: "numeric" });
const shortDate = format({ month: "short", day: "numeric" });
