import { offeredBook, type Pack, readChapterPath } from "@gutentype/content";
import {
  type BookCount,
  type BookMark,
  type ChapterCount,
  type CountBible,
  type FindNextVerse,
  type TestamentCount,
  type TestamentId,
  type TypedVerse,
  type VerseMarks,
} from "./contract.ts";

/*
 * The whole-Bible counter, worked out from the verse rows already stored. Every page reads its numbers from here
 * (ISC-99); nothing is stored or sent.
 */

const oldTestamentBooks = 39;

type Chapter = {
  /** The place of the chapter's first verse among all the Bible's verses. */
  readonly from: number;
  readonly verses: number;
  /** The verses the pack can be typed in. */
  readonly total: number;
};

type Verses = {
  readonly length: number;
  readonly books: ReadonlyMap<string, readonly Chapter[]>;
  /** 1 where the pack leaves the verse out. */
  readonly omitted: Uint8Array;
};

const known = new WeakMap<Pack, Verses>();

/** Every verse of a pack numbered from 0, worked out once: a page counts again on each finished verse. */
function versesOf(pack: Pack): Verses {
  let verses = known.get(pack);
  if (verses == null) {
    const books = new Map<string, Chapter[]>();
    const out: number[] = [];
    let from = 0;
    for (const { id, chapters } of pack.info.books) {
      books.set(
        id,
        chapters.map((count, c) => {
          const start = from;
          let total = 0;
          for (let v = 1; v <= count; v++, from++) {
            if (pack.isOmitted(id, c + 1, v)) {
              out.push(from);
            } else {
              total += 1;
            }
          }
          return { from: start, verses: count, total };
        }),
      );
    }
    const omitted = new Uint8Array(from);
    for (const at of out) omitted[at] = 1;
    verses = { length: from, books, omitted };
    known.set(pack, verses);
  }
  return verses;
}

/** A row's verse by number, or null when it names no verse of the Bible. */
function placeOf(
  { book, chapter, verse }: TypedVerse,
  verses: Verses,
): number | null {
  const at = verses.books.get(book)?.[chapter - 1];
  return at != null && verse >= 1 && verse <= at.verses
    ? at.from + verse - 1
    : null;
}

/** 1 for each verse that has a row in any pack and that the active pack can be typed in (ISC-100). */
function markTyped(rows: readonly TypedVerse[], verses: Verses): Uint8Array {
  const typed = new Uint8Array(verses.length);
  for (const row of rows) {
    const i = placeOf(row, verses);
    if (i != null && verses.omitted[i] === 0) typed[i] = 1;
  }
  return typed;
}

/** The same by address. */
export function versesTyped(
  rows: readonly TypedVerse[],
  pack: Pack,
): VerseMarks {
  const verses = versesOf(pack);
  const typed = markTyped(rows, verses);
  return {
    has(book, chapter, verse) {
      const at = verses.books.get(book)?.[chapter - 1];
      return (
        at != null &&
        verse >= 1 &&
        verse <= at.verses &&
        typed[at.from + verse - 1] === 1
      );
    },
  };
}

/** Verses typed out of the Bible's total, whole, by testament and by book. `rows` holds every pack's rows. */
export const countBible: CountBible = (rows, pack) => {
  const verses = versesOf(pack);
  const typed = markTyped(rows, verses);
  const books = pack.info.books.map((book): BookCount => {
    const chapters = verses.books.get(book.id)!.map((at, c): ChapterCount => {
      let done = 0;
      for (let i = at.from; i < at.from + at.verses; i++) done += typed[i];
      return {
        chapter: c + 1,
        typed: done,
        total: at.total,
        mark: markOf(done, at.total),
      };
    });
    const done = sum(chapters, (c) => c.typed);
    const total = sum(chapters, (c) => c.total);
    return {
      book,
      typed: done,
      total,
      mark: markOf(done, total),
      chapters,
      chaptersDone: chapters.filter((c) => c.mark === "done").length,
      chaptersTotal: chapters.length,
    };
  });
  const testament = (
    id: TestamentId,
    books: readonly BookCount[],
  ): TestamentCount => ({ id, ...tally(books), books });
  return {
    pack,
    ...tally(books),
    booksTotal: books.length,
    chaptersDone: sum(books, (b) => b.chaptersDone),
    chaptersTotal: sum(books, (b) => b.chaptersTotal),
    testaments: [
      testament("old", books.slice(0, oldTestamentBooks)),
      testament("new", books.slice(oldTestamentBooks)),
    ],
    books,
  };
};

const tally = (books: readonly BookCount[]) => ({
  typed: sum(books, (b) => b.typed),
  total: sum(books, (b) => b.total),
  booksDone: books.filter((b) => b.mark === "done").length,
});

const sum = <T>(parts: readonly T[], of: (part: T) => number): number =>
  parts.reduce((n, part) => n + of(part), 0);

const markOf = (typed: number, total: number): BookMark =>
  typed === total ? "done" : typed > 0 ? "work" : "new";

/**
 * Where Continue goes (ISC-102): the book typed last, or the one `/read` offers once that is finished, and in it the
 * first verse not typed yet of the chapter typed last. When that chapter is finished, the next open chapter of the
 * book, back round to its first. So the rows of one book alone name the same verse of it. Null when every verse is
 * typed. `rows` holds every pack's rows, in any order.
 */
export const findNextVerse: FindNextVerse = (rows, pack) => {
  const verses = versesOf(pack);
  const typed = markTyped(rows, verses);

  /** The verse typed last in each book, of those that count (ISC-100); of two typed at the same time, the one further on. */
  const last = new Map<
    string,
    { readonly row: TypedVerse; readonly at: number }
  >();
  for (const row of rows) {
    const at = placeOf(row, verses);
    if (at == null || verses.omitted[at] === 1) continue;
    const have = last.get(row.book);
    if (
      have == null ||
      row.ts > have.row.ts ||
      (row.ts === have.row.ts && at > have.at)
    ) {
      last.set(row.book, { row, at });
    }
  }

  const openIn = (bookId: string) => {
    const chapters = verses.books.get(bookId)!;
    const first = last.get(bookId)?.row.chapter ?? 1;
    for (let k = 0; k < chapters.length; k++) {
      const c = (first - 1 + k) % chapters.length;
      const { from, verses: n } = chapters[c];
      for (let v = 0; v < n; v++) {
        if (typed[from + v] === 0 && verses.omitted[from + v] === 0) {
          return { chapter: c + 1, verse: v + 1 };
        }
      }
    }
    return null;
  };

  // The offer looks at one pack's rows; a verse typed in any of them is typed here.
  const book = offeredBook(
    pack,
    [...last.values()].map(({ row: { book, ts } }) => ({
      pack: pack.id,
      book,
      ts,
    })),
    ({ id }) => openIn(id) == null,
  );
  return book == null
    ? null
    : {
        kind: last.size === 0 ? "start" : "continue",
        book,
        ...openIn(book.id)!,
      };
};

/** The address that opens Read at one verse: a new tab, a copied link and the server's own page all lead to it. */
export const versePath = (
  book: string,
  chapter: number,
  verse: number,
): string => `${readChapterPath(book, chapter)}?verse=${verse}`;

/** The verse a `versePath` names, from the address's query, or null. */
export function verseFromQuery(query: string): number | null {
  const verse = new URLSearchParams(query).get("verse") ?? "";
  return /^[1-9][0-9]{0,2}$/.test(verse) ? Number(verse) : null;
}
