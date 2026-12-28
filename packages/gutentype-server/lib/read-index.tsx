import {
  countBible,
  findNextVerse,
} from "@gutentype/challenge/lib/bible-count.ts";
import { BookStrip } from "@gutentype/challenge/lib/BookStrip.tsx";
import {
  type BibleCount,
  type BookCount,
  type BookMark,
  type NextVerse,
  type TestamentCount,
  type TypedVerse,
} from "@gutentype/challenge/lib/contract.ts";
import { challengeCopy, formatCount } from "@gutentype/challenge/lib/copy.ts";
import { stripOf } from "@gutentype/challenge/lib/strip.ts";
import {
  offerCopy,
  type Pack,
  readBookPath,
  readChapterPath,
} from "@gutentype/content";
import { type CSSProperties, type ReactNode } from "react";

/*
 * The server's `/read`: the page the browser app draws, before the app is there. Every number comes from
 * `@gutentype/challenge`, as on the app's page (ISC-99).
 */

export const symOf = {
  done: "tick",
  work: "half",
  new: "ring",
} satisfies Record<BookMark, string>;

export const markOf = {
  done: "done",
  work: "partial",
  new: "none",
} satisfies Record<BookMark, string>;

/** As wide as the app's own tiles, so the shelves do not move when it takes over (Read.module.less, `.books`). */
const shelfStyle = { "--book-least": "min(320px, 100%)" } as CSSProperties;

const Sym = ({ mark }: { readonly mark: BookMark }) => (
  <span className="gt-sym" data-sym={symOf[mark]} aria-hidden="true" />
);

/**
 * The page for a signed-in person's `rows`, from every translation. Null for anyone else: what they typed is in their
 * browser, so the page says how much there is to type and claims no count.
 */
export function ReadIndexBody({
  rows,
  pack,
}: {
  readonly rows: readonly TypedVerse[] | null;
  readonly pack: Pack;
}): ReactNode {
  const count = countBible(rows ?? [], pack);
  return (
    <>
      <h1>Read</h1>
      <div className="gt-tally">
        <Counter count={count} known={rows != null} />
        <BookStrip books={stripOf(count.books)} waiting={rows == null} />
      </div>
      <NextBook count={count} next={findNextVerse(rows ?? [], pack)} />
      {count.testaments.map((testament, i) => (
        <Testament
          key={testament.id}
          testament={testament}
          known={rows != null}
          legend={i === 0}
        />
      ))}
    </>
  );
}

function Counter({
  count,
  known,
}: {
  readonly count: BibleCount;
  readonly known: boolean;
}): ReactNode {
  const { typed, total } = count;
  return (
    <div className="gt-bible gt-bible--line">
      <div className="gt-bible__n">
        <b>{formatCount(known ? typed : total)}</b>{" "}
        <span>
          {known ? challengeCopy.ofTotalTyped(total) : challengeCopy.toType}
        </span>
      </div>
      <div className="gt-bible__parts">
        {known ? (
          <>
            {challengeCopy.books(count.booksDone, count.booksTotal)} ·{" "}
            {challengeCopy.chapters(count.chaptersDone, count.chaptersTotal)}
          </>
        ) : (
          "\u00a0"
        )}
      </div>
    </div>
  );
}

/** The book Continue goes to, at the top of the page. */
function NextBook({
  count,
  next,
}: {
  readonly count: BibleCount;
  readonly next: NextVerse | null;
}): ReactNode {
  if (next == null) {
    return (
      <article className="gt-card gt-keep" data-gt="keep">
        <div>
          <span className="gt-label">{offerCopy.finished}</span>
          <h2 className="gt-keep__name">{offerCopy.everyBook}</h2>
          <p className="gt-hint">{offerCopy.everyBookDone(count.booksTotal)}</p>
        </div>
      </article>
    );
  }
  const { kind, book, chapter, verse } = next;
  const progress = count.books.find((b) => b.book.id === book.id)!;
  const { typed, total } = progress.chapters[chapter - 1];
  const text =
    kind === "start" ? challengeCopy.startAt : challengeCopy.continueAt;
  return (
    <article className="gt-card gt-keep" data-gt="keep">
      <div>
        <span className="gt-label">
          {offerCopy.label(book, progress.typed)}
        </span>
        <h2 className="gt-keep__name">{book.name}</h2>
        <p className="gt-hint">
          {challengeCopy.versesTyped(typed, total)} in chapter {chapter} ·{" "}
          {challengeCopy.chaptersDone(
            progress.chaptersDone,
            progress.chaptersTotal,
          )}
        </p>
      </div>
      <div className="gt-keep__side">
        <a
          className="gt-btn gt-btn--main gt-btn--lg gt-go"
          href={readChapterPath(book.id, chapter)}
        >
          {text(book.name, chapter, verse)}
        </a>
      </div>
    </article>
  );
}

function Testament({
  testament: { id, typed, total, books },
  known,
  legend,
}: {
  readonly testament: TestamentCount;
  readonly known: boolean;
  readonly legend: boolean;
}): ReactNode {
  const name = challengeCopy.testament[id];
  return (
    <div className="gt-stack" data-gt-testament={id}>
      <div className="gt-row">
        <div className="gt-head">
          <h2 className="gt-h2">{name}</h2>
          <span className="gt-label">
            {books.length} books
            {known && ` · ${challengeCopy.versesTyped(typed, total)}`}
          </span>
        </div>
        {legend && (
          <ul className="gt-legend">
            {(["done", "work", "new"] as const).map((mark) => (
              <li key={mark}>
                <Sym mark={mark} />
                {challengeCopy.mark[mark]}
              </li>
            ))}
          </ul>
        )}
      </div>
      <ul
        className="gt-books"
        style={shelfStyle}
        data-gt="books"
        aria-label={name}
      >
        {books.map((count) => (
          <Book key={count.book.id} count={count} />
        ))}
      </ul>
    </div>
  );
}

function Book({
  count: { book, mark, typed, total, chaptersDone, chaptersTotal },
}: {
  readonly count: BookCount;
}): ReactNode {
  return (
    <li
      data-gt="book"
      data-gt-book={book.id}
      data-book={book.id}
      data-done={String(mark === "done")}
    >
      <a className="gt-book" data-state={mark} href={readBookPath(book.id)}>
        <span data-gt-mark={markOf[mark]}>
          <Sym mark={mark} />
        </span>
        <b>{book.name}</b>
        <small>
          {chaptersDone} of {chaptersTotal}{" "}
          {chaptersTotal === 1 ? "chapter" : "chapters"}
          <span className="gt-sr">
            {" "}
            done
            {mark === "work" && ", in progress"}
          </span>
          <br />
          {challengeCopy.verses(typed, total)}
          <span className="gt-sr"> typed</span>
        </small>
      </a>
    </li>
  );
}
