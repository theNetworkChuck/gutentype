/* ISC-216, ISC-218 and ISC-221: the plan, and how far a person is in it. */
import { test } from "node:test";
import { Pack } from "@gutentype/content";
import { deepEqual, equal, isNull, isTrue } from "rich-assert";
import { versesTyped } from "../bible-count.ts";
import {
  chapterDone,
  dateOfDay,
  dayOfChapter,
  dayStanding,
  dayToday,
  partName,
  versesOfPart,
  yearDays,
  yearPlan,
} from "./year.ts";
import { yearCopy } from "./year-copy.ts";

const { BSB, KJV } = Pack;
const marksOf = (verses: readonly (readonly [string, number, number])[]) =>
  versesTyped(
    verses.map(([book, chapter, verse]) => ({
      pack: "bsb",
      book,
      chapter,
      verse,
      speed: 200,
      accuracy: 1,
      ts: 1,
    })),
    BSB,
  );
const all = (day: number) =>
  yearPlan[day - 1].flatMap((part) =>
    [...versesOfPart(part, BSB)].map(
      ({ chapter, verse }) => [part.book, chapter, verse] as const,
    ),
  );

test("ISC-216: every verse of each translation is in exactly one day, in Bible order, some of each Testament a day", () => {
  equal(yearDays, 365);
  for (const pack of [BSB, KJV]) {
    const ids = pack.info.books.map(({ id }) => id);
    const old = new Set(ids.slice(0, 39));
    const seen: Record<"old" | "new", string[]> = { old: [], new: [] };
    for (const day of yearPlan) {
      isTrue(day.some(({ book }) => old.has(book)));
      isTrue(day.some(({ book }) => !old.has(book)));
      for (const part of day) {
        for (const { chapter, verse } of versesOfPart(part, pack)) {
          seen[old.has(part.book) ? "old" : "new"].push(
            `${part.book} ${chapter}:${verse}`,
          );
        }
      }
    }
    const want = pack.info.books.flatMap(({ id, chapters }) =>
      chapters.flatMap((verses, c) =>
        Array.from({ length: verses }, (_, v) => v + 1)
          .filter((verse) => !pack.isOmitted(id, c + 1, verse))
          .map((verse) => `${id} ${c + 1}:${verse}`),
      ),
    );
    deepEqual([...seen.old, ...seen.new], want);
  }
});

test("ISC-216: no day is more than 1.3 times the average to type", async () => {
  const letters = new Map<string, readonly (readonly string[])[]>();
  const { loadBook } = await import("@gutentype/content");
  for (const { id } of BSB.info.books) {
    letters.set(id, (await loadBook(BSB, id)).chapters);
  }
  const sizes = yearPlan.map((day) =>
    day.reduce((sum, part) => {
      for (const { chapter, verse } of versesOfPart(part, BSB)) {
        sum += letters.get(part.book)![chapter - 1][verse - 1].length;
      }
      return sum;
    }, 0),
  );
  const average = sizes.reduce((a, b) => a + b, 0) / yearDays;
  isTrue(Math.max(...sizes) <= 1.3 * average);
});

test("a verse is looked up in its own chapter only", () => {
  const marks = marksOf([["john", 1, 51]]);
  isTrue(marks.has("john", 1, 51));
  isTrue(!marks.has("john", 2, 0));
  isTrue(!marks.has("john", 1, 52));
});

test("the day a person is on, by their own calendar", () => {
  isNull(dayToday(""));
  isNull(dayToday("not a date"));
  equal(dayToday("2027-01-01", "2027-01-01"), 1);
  equal(dayToday("2027-01-02", "2027-01-01"), 1, "a flight west");
  equal(dayToday("2027-01-01", "2027-03-15"), 74);
  equal(dayToday("2027-01-01", "2027-12-31"), 365);
  equal(dateOfDay("2027-01-01", 365), "2027-12-31");
});

test("parts are named as a person would say them", () => {
  deepEqual(
    yearPlan[0].map((part) => partName(part, BSB)),
    ["Genesis 1–2", "Matthew 1"],
  );
  equal(partName(yearPlan[4][1], BSB), "Matthew 5:1–24");
});

test("ISC-218: a day's count, its mark and its next verse", () => {
  const fresh = dayStanding(1, BSB, marksOf([]));
  equal(fresh.total, 81);
  equal(fresh.mark, "new");
  deepEqual(fresh.next!.at, { chapter: 1, verse: 1 });

  const verses = all(1);
  const half = dayStanding(1, BSB, marksOf(verses.slice(0, 57)));
  equal(half.typed, 57);
  equal(half.mark, "work");
  equal(half.next!.part.book, "matthew");
  deepEqual(half.next!.at, { chapter: 1, verse: 2 });

  const done = dayStanding(1, BSB, marksOf(verses));
  equal(done.mark, "done");
  isNull(done.next);
});

test("ISC-219: a chapter belongs to today, or else to the first open day before it", () => {
  const none = marksOf([]);
  equal(dayOfChapter(1, "genesis", 2, BSB, none)!.day, 1);
  isNull(dayOfChapter(1, "genesis", 3, BSB, none), "not yet");
  equal(dayOfChapter(3, "genesis", 2, BSB, none)!.day, 1, "still open");
  isNull(dayOfChapter(3, "genesis", 2, BSB, marksOf(all(1))), "done before");
  equal(dayOfChapter(6, "matthew", 5, BSB, none)!.day, 6);
  equal(dayOfChapter(900, "revelation", 22, BSB, none)!.day, 365);
  // Matthew 5 is two days' work: today's half is all that today asks for.
  const today = dayStanding(5, BSB, none);
  isTrue(!chapterDone(today, "matthew", 5, BSB, none));
  const part = marksOf(all(5).filter(([book]) => book === "matthew"));
  isTrue(chapterDone(today, "matthew", 5, BSB, part));
});

test("ISC-221: no string counts days missed, or scolds", () => {
  const text = Object.values(yearCopy)
    .map((value) =>
      typeof value === "function"
        ? (value as (a: unknown, b: unknown, c: unknown) => string)(2, 3, 4)
        : typeof value === "string"
          ? value
          : Object.values(value).join(" "),
    )
    .join("\n");
  isNull(
    /\b(miss|missed|behind|late|lost|lose|fail|failed|catch up|should|must|only)\b/i.exec(
      text,
    ),
  );
});
