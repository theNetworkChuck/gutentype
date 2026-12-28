import { type BookInfo, Pack } from "@gutentype/content";
import { countBible } from "./bible-count.ts";
import { type ShareStanding } from "./contract.ts";
import { readStrip, stripAgrees } from "./strip.ts";

/*
 * The one reader of a share link (ISC-109): the server's page, its picture and the browser all take the card from here,
 * so none of them can show another card than the rest. It pulls in no stylesheet.
 *
 * Every value it gives is a number, a real date or a name from the translation's own list. Nothing a link says is passed
 * on as text.
 */

/** The fields of a share link, in order (CONTRACTS § 3). Links made before the standing lack the last three. */
export const shareCardFields = [
  "pack",
  "book",
  "wpm",
  "acc",
  "date",
  "typed",
  "total",
  "books",
] as const;

export type SharedCard = {
  readonly pack: Pack;
  readonly book: BookInfo;
  /** Whole words per minute. */
  readonly wpm: number;
  /** Whole percent. */
  readonly acc: number;
  /** `YYYY-MM-DD`, a day of the calendar. */
  readonly date: string;
  /** Verses typed out of the whole Bible's total, and the strip; null on an older link, and when the two are not a standing. */
  readonly bible: ShareStanding | null;
};

/** Card speed bounds; anything outside is not a real card. */
export const maxShareWpm = 400;

function numberUpTo(value: string | null, max: number): number | null {
  if (value == null || !/^\d{1,4}(\.\d{1,4})?$/.test(value)) return null;
  const n = Number(value);
  return n <= max ? n : null;
}

/** Whether it is a day of the calendar, written `YYYY-MM-DD`. */
export function isShareDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

/**
 * What a finished book's card says of the whole Bible, for the card and for its link alike. Null when fewer verses are
 * typed than the book itself has; without the strip when it is not one, or when it and the number typed contradict.
 */
export function standingOf(
  typed: number,
  strip: string | null,
  pack: Pack,
  book: string,
): ShareStanding | null {
  const { total, books } = countBible([], pack);
  const finished = books.find((count) => count.book.id === book);
  if (finished == null || typed < finished.total || typed > total) return null;
  const code = readStrip(strip, pack, book);
  return code != null && stripAgrees(code, typed, pack)
    ? { typed, total, books: code }
    : { typed, total };
}

function parseStanding(
  query: URLSearchParams,
  pack: Pack,
  book: BookInfo,
): ShareStanding | null {
  const typed = query.get("typed") ?? "";
  const { total } = countBible([], pack);
  return query.get("total") === String(total) && /^\d{1,5}$/.test(typed)
    ? standingOf(Number(typed), query.get("books"), pack, book.id)
    : null;
}

/** The card in a share link's query, or null when any of its first five fields is missing or wrong. */
export function parseShareLink(query: URLSearchParams): SharedCard | null {
  const pack = Pack.ALL.find(({ id }) => id === query.get("pack"));
  const book = pack?.book(query.get("book") ?? "");
  const wpm = numberUpTo(query.get("wpm"), maxShareWpm);
  const acc = numberUpTo(query.get("acc"), 100);
  const date = query.get("date");
  if (
    pack == null ||
    book == null ||
    wpm == null ||
    acc == null ||
    date == null ||
    !isShareDate(date)
  ) {
    return null;
  }
  return {
    pack,
    book,
    wpm: Math.round(wpm),
    // The first links gave a fraction: up to 1 it is one, so 1 is every key right.
    acc: Math.round(acc <= 1 ? acc * 100 : acc),
    date,
    bible: parseStanding(query, pack, book),
  };
}
