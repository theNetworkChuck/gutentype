import { type Pack } from "@gutentype/content";
import { type BookMark, type VerseMarks } from "../contract.ts";
import { isLocalDate, localDate } from "../daily/dates.ts";
import plan from "./plan.json" with { type: "json" };

/*
 * Bible in a Year: 365 days, each with some of the Old Testament and some of the New. Who joined, and when, is one
 * setting (`gutentypeProps.year`); how far they are is worked out from the verses typed, like the whole-Bible counter.
 */

/** A run of verses in one book. */
export type YearPart = {
  readonly book: string;
  readonly from: VerseAt;
  readonly to: VerseAt;
};

export type VerseAt = { readonly chapter: number; readonly verse: number };

/** `gutentype-tools/year-plan.ts` writes it. Day 1 is the first. */
export const yearPlan: readonly (readonly YearPart[])[] = (
  plan as [string, number, number, number, number][][]
).map((day) =>
  day.map(([book, chapter, verse, lastChapter, lastVerse]) => ({
    book,
    from: { chapter, verse },
    to: { chapter: lastChapter, verse: lastVerse },
  })),
);

export const yearDays = yearPlan.length;

const ordinal = (date: string) => Date.parse(date) / 86_400_000;

/** Today's day of the plan, from 1; past 365 once the year is over. Null for someone who has not joined. */
export function dayToday(
  start: string,
  today: string = localDate(),
): number | null {
  // After a flight west the start can be tomorrow: it is Day 1 until then.
  return isLocalDate(start)
    ? Math.max(1, ordinal(today) - ordinal(start) + 1)
    : null;
}

/** The date of a day of the plan. */
export const dateOfDay = (start: string, day: number): string =>
  new Date((ordinal(start) + day - 1) * 86_400_000).toISOString().slice(0, 10);

/** The verses of a part that the translation has, in order. */
export function* versesOfPart(
  { book, from, to }: YearPart,
  pack: Pack,
): Generator<VerseAt> {
  const { chapters } = pack.book(book)!;
  for (let chapter = from.chapter; chapter <= to.chapter; chapter++) {
    const first = chapter === from.chapter ? from.verse : 1;
    const last = chapter === to.chapter ? to.verse : chapters[chapter - 1];
    for (let verse = first; verse <= last; verse++) {
      if (!pack.isOmitted(book, chapter, verse)) yield { chapter, verse };
    }
  }
}

/** "Genesis 1–2", "Matthew 5:1–24", "Psalm 119:1–22" as the translation names the book. */
export function partName({ book, from, to }: YearPart, pack: Pack): string {
  const { name, chapters } = pack.book(book)!;
  const whole = from.verse === 1 && to.verse === chapters[to.chapter - 1];
  if (whole) {
    return from.chapter === to.chapter
      ? `${name} ${from.chapter}`
      : `${name} ${from.chapter}–${to.chapter}`;
  }
  return from.chapter === to.chapter
    ? `${name} ${from.chapter}:${from.verse}–${to.verse}`
    : `${name} ${from.chapter}:${from.verse}–${to.chapter}:${to.verse}`;
}

export type PartStanding = {
  readonly part: YearPart;
  readonly name: string;
  readonly typed: number;
  readonly total: number;
  /** The first verse not typed yet; the first of all once every one is. */
  readonly at: VerseAt;
};

export type DayStanding = {
  readonly day: number;
  readonly parts: readonly PartStanding[];
  readonly typed: number;
  readonly total: number;
  readonly mark: BookMark;
  /** The part the day goes on in; null once it is done. */
  readonly next: PartStanding | null;
};

/** How far a day is. `marks` is null while it is not known what is typed: the counts are then not the person's. */
export function dayStanding(
  day: number,
  pack: Pack,
  marks: VerseMarks | null,
): DayStanding {
  const parts = yearPlan[day - 1].map((part): PartStanding => {
    let typed = 0;
    let total = 0;
    let at: VerseAt | null = null;
    for (const verse of versesOfPart(part, pack)) {
      total += 1;
      if (marks?.has(part.book, verse.chapter, verse.verse)) typed += 1;
      else at ??= verse;
    }
    return {
      part,
      name: partName(part, pack),
      typed,
      total,
      at: at ?? part.from,
    };
  });
  const typed = parts.reduce((n, part) => n + part.typed, 0);
  const total = parts.reduce((n, part) => n + part.total, 0);
  return {
    day,
    parts,
    typed,
    total,
    mark: typed === total ? "done" : typed > 0 ? "work" : "new",
    next: parts.find((part) => part.typed < part.total) ?? null,
  };
}

/** Every day, Day 1 first. */
export const yearStanding = (
  pack: Pack,
  marks: VerseMarks | null,
): readonly DayStanding[] =>
  yearPlan.map((_, i) => dayStanding(i + 1, pack, marks));

/**
 * The day a chapter of Read belongs to for this person: today's, or else the first one still open before it. Null when
 * the chapter is in none of them.
 */
export function dayOfChapter(
  today: number,
  book: string,
  chapter: number,
  pack: Pack,
  marks: VerseMarks,
): DayStanding | null {
  const has = (day: number) =>
    yearPlan[day - 1].some(
      (part) =>
        part.book === book &&
        part.from.chapter <= chapter &&
        chapter <= part.to.chapter,
    );
  const last = Math.min(today, yearDays);
  if (has(last)) return dayStanding(last, pack, marks);
  for (let day = 1; day < last; day++) {
    if (!has(day)) continue;
    const standing = dayStanding(day, pack, marks);
    if (standing.next != null) return standing;
  }
  return null;
}

/** Nothing of this chapter is left to type in the day. */
export const chapterDone = (
  { parts }: DayStanding,
  book: string,
  chapter: number,
  pack: Pack,
  marks: VerseMarks,
): boolean =>
  parts
    .filter(({ part }) => part.book === book)
    .every(({ part }) =>
      [...versesOfPart(part, pack)].every(
        (at) => at.chapter !== chapter || marks.has(book, at.chapter, at.verse),
      ),
    );
