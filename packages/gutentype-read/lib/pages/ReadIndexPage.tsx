import {
  type BookInfo,
  featuredBookId,
  offerCopy,
  offeredBook,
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
  isBookDone,
  nextUntypedVerse,
  rowsOf,
  summarize,
  type VerseRow,
} from "../progress/rows.ts";
import { useReadProgress } from "../progress/store.ts";
import * as styles from "../Read.module.less";
import {
  bookFrames,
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

/** `/read`: every book of the active pack with chapters done out of total, John first (ISC-13). */
export function ReadIndexPage(): ReactNode {
  const pack = usePack();
  const { rows } = useReadProgress(pack);
  const books = readIndexBooks(pack);
  const oldTestament = books.slice(0, oldTestamentCount);
  const newTestament = books.slice(oldTestamentCount);

  return (
    <Page>
      <PageName>{readCopy.indexTitle}</PageName>
      <BandAside>
        <p>{readCopy.indexIntro}</p>
      </BandAside>

      <OfferCard pack={pack} rows={rows} />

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

/** The book to type next, at the top of the page. */
function OfferCard({
  pack,
  rows,
}: {
  readonly pack: Pack;
  readonly rows: readonly VerseRow[];
}): ReactNode {
  const book = offeredBook(pack, rows, (book) =>
    isBookDone(rows, pack, book.id, book),
  );
  if (book == null) {
    return (
      <article className="gt-card gt-keep">
        <div>
          <span className="gt-label">{offerCopy.finished}</span>
          <h2 className="gt-keep__name">{offerCopy.everyBook}</h2>
          <p className="gt-hint">
            {offerCopy.everyBookDone(pack.info.books.length)}
          </p>
        </div>
      </article>
    );
  }
  const progress = bookProgress(rows, pack, book);
  const summary = summarize(rowsOf(rows, pack, book.id));
  const next = nextUntypedVerse(rows, pack, book.id, book)!;
  const chapter = chapterProgress(rows, pack, book.id, next.chapter, book);
  const frames = bookFrames(progress);
  const chaptersDone = readCopy.chaptersDone(
    progress.chaptersDone,
    book.chapters.length,
  );
  return (
    <article className="gt-card gt-keep">
      <div>
        <span className="gt-label">
          {offerCopy.label(book, progress.typed)}
        </span>
        <h2 className="gt-keep__name">{book.name}</h2>
        <p className="gt-hint">
          {readCopy.versesTyped(chapter.typed, chapter.total)} in chapter{" "}
          {next.chapter} · {chaptersDone}
        </p>
        {frames.length <= 36 && (
          <FilmStrip frames={frames} label={`${book.name}: ${chaptersDone}`} />
        )}
      </div>
      <div className={clsx("gt-keep__side", styles.keepSide)}>
        {summary != null && (
          <Readouts>
            <Readout
              value={(summary.speed / 5).toFixed(1)}
              name={readCopy.speed}
            />
            <Readout
              value={`${Math.round(summary.accuracy * 100)}%`}
              name={readCopy.accuracy}
            />
          </Readouts>
        )}
        <Link
          className={clsx("gt-btn gt-btn--main gt-btn--lg", styles.resumeBtn)}
          to={readChapterPath(book.id, next.chapter)}
        >
          {progress.typed > 0
            ? readCopy.continueAt(book.name, next.chapter, next.verse)
            : readCopy.startAt(book.name)}
        </Link>
      </div>
    </article>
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
