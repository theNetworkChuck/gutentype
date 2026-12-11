import {
  type BookInfo,
  type Pack,
  readBookPath,
  readChapterPath,
} from "@gutentype/content";
import {
  BandAside,
  FilmStrip,
  Heading,
  PageName,
  Readout,
  Readouts,
  Sym,
} from "@gutentype/ink";
import { clsx } from "clsx";
import { type ReactNode } from "react";
import { Link } from "react-router";
import { readCopy } from "../copy.ts";
import {
  bookProgress,
  chapterProgress,
  nextUntypedVerse,
  rowsOf,
  summarize,
  type VerseRow,
} from "../progress/rows.ts";
import { useReadProgress } from "../progress/store.ts";
import * as styles from "../Read.module.less";
import {
  bookFrames,
  featuredBookId,
  kitState,
  type MarkState,
  Page,
  StateLegend,
  stateSym,
  usePack,
} from "./parts.tsx";

const oldTestamentCount = 39;

/** Every book of the pack in canonical Bible order. */
export function readIndexBooks(pack: Pack): BookInfo[] {
  return [...pack.info.books];
}

/** Picks the best book for the Keep going card: most recently typed unfinished book, or John. */
function keepGoingBook(
  pack: Pack,
  rows: readonly VerseRow[],
  books: readonly BookInfo[],
): BookInfo {
  let best: BookInfo | null = null;
  let bestTs = -1;
  for (const book of books) {
    const bookRows = rowsOf(rows, pack, book.id);
    if (bookRows.length === 0) continue;
    const progress = bookProgress(rows, pack, book);
    if (progress.done) continue;
    const lastTs = Math.max(...bookRows.map((r) => r.ts));
    if (lastTs > bestTs) {
      bestTs = lastTs;
      best = book;
    }
  }
  return best ?? pack.book(featuredBookId) ?? books[0];
}

/** `/read`: every book of the active pack with chapters done out of total, John first (ISC-13). */
export function ReadIndexPage(): ReactNode {
  const pack = usePack();
  const { rows } = useReadProgress(pack);
  const books = readIndexBooks(pack);
  const oldTestament = books.slice(0, oldTestamentCount);
  const newTestament = books.slice(oldTestamentCount);
  const keepBook = keepGoingBook(pack, rows, books);
  const keepProgress = bookProgress(rows, pack, keepBook);
  const keepSummary = summarize(rowsOf(rows, pack, keepBook.id));
  const keepNext = nextUntypedVerse(rows, pack, keepBook.id, keepBook);
  const keepChap =
    keepNext != null
      ? chapterProgress(rows, pack, keepBook.id, keepNext.chapter, keepBook)
      : null;
  const frames = bookFrames(keepProgress);

  return (
    <Page>
      <PageName>{readCopy.indexTitle}</PageName>
      <BandAside>
        <p>{readCopy.indexIntro}</p>
      </BandAside>

      <article className="gt-card gt-keep">
        <div>
          <span className="gt-label">
            {keepProgress.typed > 0 ? "Keep going" : readCopy.featured}
          </span>
          <h2 className="gt-keep__name">{keepBook.name}</h2>
          <p className="gt-hint">
            {keepNext != null && keepChap != null
              ? `${readCopy.versesTyped(keepChap.typed, keepChap.total)} in chapter ${keepNext.chapter} · `
              : ""}
            {readCopy.chaptersDone(
              keepProgress.chaptersDone,
              keepBook.chapters.length,
            )}
          </p>
          {frames.length <= 36 && (
            <FilmStrip
              frames={frames}
              label={`${keepBook.name}: ${readCopy.chaptersDone(keepProgress.chaptersDone, keepBook.chapters.length)}`}
            />
          )}
        </div>
        <div className={clsx("gt-keep__side", styles.keepSide)}>
          {keepSummary != null && (
            <Readouts>
              <Readout
                value={(keepSummary.speed / 5).toFixed(1)}
                name={readCopy.speed}
              />
              <Readout
                value={`${Math.round(keepSummary.accuracy * 100)}%`}
                name={readCopy.accuracy}
              />
            </Readouts>
          )}
          {keepNext != null ? (
            <Link
              className={clsx(
                "gt-btn gt-btn--main gt-btn--lg",
                styles.resumeBtn,
              )}
              to={readChapterPath(keepBook.id, keepNext.chapter)}
            >
              {keepProgress.typed > 0
                ? readCopy.continueAt(
                    keepBook.name,
                    keepNext.chapter,
                    keepNext.verse,
                  )
                : readCopy.startAt(keepBook.name)}
            </Link>
          ) : (
            <Link
              className={clsx(
                "gt-btn gt-btn--main gt-btn--lg",
                styles.resumeBtn,
              )}
              to={readBookPath(keepBook.id)}
            >
              {keepBook.name}
            </Link>
          )}
        </div>
      </article>

      <div className="gt-stack">
        <div className="gt-row">
          <Heading
            label={`${oldTestament.length} books · the count is chapters done`}
          >
            {readCopy.oldTestament}
          </Heading>
          <StateLegend />
        </div>
        <ul className="gt-books" aria-label={readCopy.oldTestament}>
          {oldTestament.map((book) => (
            <BookItem
              key={book.id}
              pack={pack}
              book={book}
              rows={rows}
              featured={book.id === featuredBookId}
            />
          ))}
        </ul>
      </div>

      {newTestament.length > 0 && (
        <div className="gt-stack">
          <Heading label={`${newTestament.length} books`}>
            {readCopy.newTestament}
          </Heading>
          <ul className="gt-books" aria-label={readCopy.newTestament}>
            {newTestament.map((book) => (
              <BookItem
                key={book.id}
                pack={pack}
                book={book}
                rows={rows}
                featured={book.id === featuredBookId}
              />
            ))}
          </ul>
        </div>
      )}
    </Page>
  );
}

function BookItem({
  pack,
  book,
  rows,
  featured,
}: {
  readonly pack: Pack;
  readonly book: BookInfo;
  readonly rows: readonly VerseRow[];
  readonly featured: boolean;
}): ReactNode {
  const progress = bookProgress(rows, pack, book);
  const total = book.chapters.length;
  const state: MarkState = progress.done
    ? "done"
    : progress.typed > 0
      ? "partial"
      : "none";
  const dataState = kitState(state);
  const sym = stateSym(state);
  return (
    <li data-gt-book={book.id}>
      <Link
        className="gt-book"
        data-state={dataState}
        to={readBookPath(book.id)}
      >
        <span data-gt-mark={state}>
          <Sym name={sym} />
        </span>
        <b>{book.name}</b>
        <small>
          {featured && (
            <span className={styles.srOnly}>{readCopy.featured} </span>
          )}
          {progress.chaptersDone} of {total}
          <span className={styles.srOnly}>
            {" "}
            {total === 1 ? "chapter done" : "chapters done"}
            {state === "partial" && ", in progress"}
          </span>
        </small>
      </Link>
    </li>
  );
}
