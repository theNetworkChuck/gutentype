import { type CSSProperties, type ReactNode } from "react";
import { type BibleStripProps, type BookStripProps } from "./contract.ts";
import { standsApart, stripGrow, stripLabel, stripOf } from "./strip.ts";

/*
 * All 66 books in one line. It pulls in no stylesheet, so the server draws it with these same parts.
 */

/** Finished solid, in progress hatched as far as it is typed, not started outlined; while waiting, all dashed. */
export function BookStrip({
  books,
  here,
  waiting = false,
}: BookStripProps): ReactNode {
  return (
    <span
      className="gt-ribbon"
      data-gt="bible-strip"
      role={waiting ? undefined : "img"}
      aria-label={waiting ? undefined : stripLabel(books)}
      aria-hidden={waiting || undefined}
    >
      {books.map((book) => (
        <i
          key={book.id}
          data-book={book.id}
          data-state={waiting ? "wait" : book.mark}
          data-apart={standsApart(book) ? "" : undefined}
          data-here={book.id === here ? "" : undefined}
          style={
            {
              "--grow": stripGrow(book),
              "--c": waiting ? 0 : Number(book.part.toFixed(3)),
            } as CSSProperties
          }
        />
      ))}
    </span>
  );
}

/** The strip of the count every page shows. */
export function BibleStrip({ view }: BibleStripProps): ReactNode {
  return <BookStrip books={stripOf(view.count.books)} waiting={view.pending} />;
}
