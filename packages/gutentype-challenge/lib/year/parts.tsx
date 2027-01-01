import { GutentypePaths } from "@gutentype/content";
import { fraction, Heading, Sym } from "@gutentype/ink";
import { type ReactNode } from "react";
import { Link } from "react-router";
import { versePath } from "../bible-count.ts";
import { type BibleView } from "../contract.ts";
import {
  chapterDone,
  dayOfChapter,
  type DayStanding,
  dayStanding,
  dayToday,
  type PartStanding,
  yearDays,
} from "./year.ts";
import { yearCopy } from "./year-copy.ts";

/** To the first verse of a part not typed yet. */
export const partPath = ({ part, at }: PartStanding): string =>
  versePath(part.book, at.chapter, at.verse);

/** The day's next verse; nothing once the day is done. */
export function DayButton({
  standing: { next, typed },
  view,
}: {
  readonly standing: DayStanding;
  readonly view: BibleView;
}): ReactNode {
  if (next == null) return null;
  const { name } = view.count.pack.book(next.part.book)!;
  const text = typed === 0 ? yearCopy.startAt : yearCopy.continueAt;
  return (
    <Link
      className="gt-btn gt-btn--main gt-btn--lg gt-go"
      to={partPath(next)}
      data-gt="year-go"
    >
      {text(name, next.at.chapter, next.at.verse)}
    </Link>
  );
}

/** A day's parts, each a link, with how much of it is typed. */
export function DayParts({
  standing,
  known,
}: {
  readonly standing: DayStanding;
  /** It is known what is typed. */
  readonly known: boolean;
}): ReactNode {
  return (
    <ul className="gt-year__parts">
      {standing.parts.map((part) => (
        <li key={part.name}>
          <Link to={partPath(part)}>{part.name}</Link>
          <span className="gt-goal__bar" aria-hidden="true">
            <i style={fraction(known ? part.typed / part.total : 0)} />
          </span>
          <small>
            {known ? yearCopy.verses(part.typed, part.total) : "\u00a0"}
          </small>
        </li>
      ))}
    </ul>
  );
}

/**
 * Bible in a Year on the front page: today's day for someone who joined, and for anyone else what it is, once, with the
 * way to the plan (ISC-218, ISC-222).
 */
export function YearCard({
  view,
  start,
}: {
  readonly view: BibleView;
  /** Day 1, or empty. */
  readonly start: string;
}): ReactNode {
  const today = dayToday(start);
  if (today == null) {
    return (
      <section className="gt-year gt-card" data-gt="year-card" data-joined="no">
        <div className="gt-year__text">
          <Heading small={true}>{yearCopy.title}</Heading>
          <p>{yearCopy.offer}</p>
        </div>
        <Link className="gt-btn gt-btn--lg" to={GutentypePaths.year}>
          {yearCopy.see}
        </Link>
      </section>
    );
  }
  const standing = dayStanding(
    Math.min(today, yearDays),
    view.count.pack,
    view.typed ?? null,
  );
  const known = view.typed != null;
  return (
    <section
      className="gt-year gt-card"
      data-gt="year-card"
      data-joined="yes"
      data-day={standing.day}
    >
      <div className="gt-year__text">
        <Heading small={true} label={yearCopy.dayOf(standing.day, yearDays)}>
          {yearCopy.title}
        </Heading>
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
        <Link className="gt-btn" to={GutentypePaths.year}>
          {yearCopy.see}
        </Link>
      </div>
    </section>
  );
}

/**
 * Where the day goes on once its part of this chapter is typed. Null while some of that is open, once the day is done,
 * for any other chapter, and for someone who has not joined.
 */
export function yearOnward(
  view: BibleView,
  start: string,
  book: string,
  chapter: number,
): PartStanding | null {
  const today = dayToday(start);
  const marks = view.typed;
  if (today == null || marks == null) return null;
  const { pack } = view.count;
  const day = dayOfChapter(today, book, chapter, pack, marks);
  return day != null && chapterDone(day, book, chapter, pack, marks)
    ? day.next
    : null;
}

/**
 * On a chapter that is part of an open day: how far the day is, and the way to its next part once this chapter's is
 * typed (ISC-219). Nothing for someone who has not joined, or on any other chapter.
 */
export function YearLine({
  view,
  start,
  book,
  chapter,
  finished,
}: {
  readonly view: BibleView;
  readonly start: string;
  readonly book: string;
  readonly chapter: number;
  /** The chapter's result is on the page, and its button goes on with the day. */
  readonly finished: boolean;
}): ReactNode {
  const today = dayToday(start);
  const marks = view.typed;
  if (today == null || marks == null) return null;
  const { pack } = view.count;
  const day = dayOfChapter(today, book, chapter, pack, marks);
  if (day == null) return null;
  const { next } = day;
  const onward = finished ? null : yearOnward(view, start, book, chapter);
  return (
    <div className="gt-year-line" data-gt="year-line" data-day={day.day}>
      <span>
        <Link to={GutentypePaths.year}>{yearCopy.title}</Link>
        {" · "}
        {next == null ? (
          <b>
            <Sym name="tick" /> {yearCopy.dayDone(day.day)}
          </b>
        ) : (
          `${yearCopy.day(day.day)} · ${yearCopy.verses(day.typed, day.total)}`
        )}
      </span>
      {onward != null && (
        <Link className="gt-btn gt-btn--main" to={partPath(onward)}>
          {yearCopy.next(
            `${pack.book(onward.part.book)!.name} ${onward.at.chapter}:${onward.at.verse}`,
          )}
        </Link>
      )}
    </div>
  );
}
