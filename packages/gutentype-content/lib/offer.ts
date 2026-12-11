import { type BookInfo, type Pack } from "./pack.ts";

/*
 * The card at the top of `/read`. The server draws it first and the browser draws it again, so which book it offers and
 * what it calls it are decided here, once.
 */

/** The book a new reader is offered (ISC-13, ISC-38). */
export const featuredBookId = "john";

/** The book under way typed last, else John, else the next one after the book finished last; null when all are done. */
export function offeredBook(
  pack: Pack,
  rows: readonly {
    readonly pack: string;
    readonly book: string;
    readonly ts: number;
  }[],
  isDone: (book: BookInfo) => boolean,
): BookInfo | null {
  const { books } = pack.info;
  const last = new Map<string, number>();
  for (const { pack: packId, book, ts } of rows) {
    if (packId === pack.id) {
      last.set(book, Math.max(last.get(book) ?? 0, ts));
    }
  }
  const typed = books
    .filter(({ id }) => last.has(id))
    .sort((a, b) => last.get(b.id)! - last.get(a.id)!);
  const after = typed.length > 0 ? books.indexOf(typed[0]) + 1 : 0;
  return (
    [
      ...typed,
      ...books.filter(({ id }) => id === featuredBookId),
      ...books.slice(after),
      ...books.slice(0, after),
    ].find((book) => !isDone(book)) ?? null
  );
}

export const offerCopy = {
  /** What the card calls the book it offers. */
  label: (book: BookInfo, versesTyped: number) =>
    versesTyped > 0
      ? "Keep going"
      : book.id === featuredBookId
        ? "Featured"
        : "Next book",
  finished: "Finished",
  everyBook: "Every book",
  everyBookDone: (total: number) => `${total} of ${total} books done`,
} as const;
