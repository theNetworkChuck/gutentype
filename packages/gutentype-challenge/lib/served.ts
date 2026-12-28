import { type Pack } from "@gutentype/content";
import { countBible } from "./bible-count.ts";
import {
  type BibleCount,
  type BibleView,
  type NextVerse,
  type TypedVerse,
} from "./contract.ts";

/*
 * What the server counted for a signed-in person, handed to the browser app with the page. The app starts before it has
 * read the account's verses itself; until it has, it shows these numbers and not fewer. The server writes them on the
 * page's `main`, and the store reads them there. It pulls in no stylesheet.
 */

export const servedAttribute = "data-gt-progress";

type Served = {
  readonly pack: string;
  /** Verses typed by chapter, for the books that have one. */
  readonly typed: Readonly<Record<string, readonly number[]>>;
  readonly next:
    | (Pick<NextVerse, "kind" | "chapter" | "verse"> & {
        readonly book: string;
      })
    | null;
};

export function writeServed(count: BibleCount, next: NextVerse | null): string {
  const served: Served = {
    pack: count.pack.id,
    typed: Object.fromEntries(
      count.books
        .filter(({ typed }) => typed > 0)
        .map(({ book, chapters }) => [book.id, chapters.map((c) => c.typed)]),
    ),
    next: next && { ...next, book: next.book.id },
  };
  return JSON.stringify(served);
}

/** The server's count and next verse; null when it wrote none, or wrote them for another translation. */
export function readServed(
  text: string | null,
  pack: Pack,
): Pick<BibleView, "count" | "next"> | null {
  if (text == null) return null;
  const { pack: id, typed, next } = JSON.parse(text) as Served;
  if (id !== pack.id) return null;
  const rows: TypedVerse[] = [];
  for (const book of pack.info.books) {
    typed[book.id]?.forEach((n, i) => {
      // Which verses they are is not told, and the count does not say: the chapter's first ones stand for them.
      for (let verse = 1, left = n; left > 0; verse++) {
        if (verse > book.chapters[i]) break;
        if (pack.isOmitted(book.id, i + 1, verse)) continue;
        rows.push({ pack: id, book: book.id, chapter: i + 1, verse, ts: 0 });
        left--;
      }
    });
  }
  const book = next && pack.book(next.book);
  return {
    count: countBible(rows, pack),
    next: next && book ? { ...next, book } : null,
  };
}
