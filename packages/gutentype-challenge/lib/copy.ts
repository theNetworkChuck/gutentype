import { type BookMark, type TestamentId } from "./contract.ts";

/*
 * Every string the challenge's shared parts show, in one place for the string audits (ISC-115, ISC-116). Facts only.
 */

/** 31,086. */
export const formatCount = (value: number): string =>
  value.toLocaleString("en-US");

const outOf = (typed: number, total: number) =>
  `${formatCount(typed)} of ${formatCount(total)}`;

const markWords = {
  done: "finished",
  work: "in progress",
  new: "not started",
} satisfies Record<BookMark, string>;

export const challengeCopy = {
  /** The challenge in one line: the front page's first heading. */
  title: "Type the whole Bible",
  /** Over the counter where it stands among other numbers, on Profile. */
  wholeBible: "The whole Bible",
  /** The strip of all 66 books, for a screen reader. */
  strip: (done: number, total: number, work: number) =>
    `${outOf(done, total)} books finished, ${formatCount(work)} in progress`,
  /** Under the total, for a person who has typed nothing. */
  toType: "verses to type, any book in any order",
  /** Under the number typed. */
  ofTotalTyped: (total: number) => `of ${formatCount(total)} verses typed`,
  versesTyped: (typed: number, total: number) =>
    `${outOf(typed, total)} verses typed`,
  verses: (typed: number, total: number) => `${outOf(typed, total)} verses`,
  /** After a testament's number typed, which stands larger. */
  ofVerses: (total: number) => `of ${formatCount(total)} verses`,
  nothingTyped: "0 typed",
  books: (done: number, total: number) => `${outOf(done, total)} books`,
  chapters: (done: number, total: number) => `${outOf(done, total)} chapters`,
  chaptersDone: (done: number, total: number) =>
    `${outOf(done, total)} ${total === 1 ? "chapter" : "chapters"} done`,
  /** A row of the by-book list: `329 of 1,533`, and for a screen reader what it counts and the mark. */
  count: outOf,
  rowRest: (mark: BookMark) => `verses, ${markWords[mark]}`,
  noBookStarted: "No book started yet.",
  showAll: (books: number) => `Show all ${books} books`,
  showStarted: "Show started books only",
  /** The finished-book card's whole-Bible line (ISC-109). */
  standing: (typed: number, total: number) =>
    `${outOf(typed, total)} verses of the Bible typed`,
  startAt: (book: string, chapter: number, verse: number) =>
    `Start at ${book} ${chapter}:${verse}`,
  continueAt: (book: string, chapter: number, verse: number) =>
    `Continue at ${book} ${chapter}:${verse}`,
  /** The Continue control before the rows are read, and once every verse is typed. */
  allBooks: "All 66 books",
  loading: "Counting verses",
  testament: {
    old: "Old Testament",
    new: "New Testament",
  } satisfies Record<TestamentId, string>,
  mark: markWords,
} as const;
