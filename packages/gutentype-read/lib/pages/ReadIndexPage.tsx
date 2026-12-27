import {
  BibleCounter,
  type BibleView,
  type BookCount,
  BookMarkLegend,
  challengeCopy,
  ContinueLink,
  type NextVerse,
  type TestamentCount,
  useBibleView,
} from "@gutentype/challenge";
import {
  type BookInfo,
  featuredBookId,
  offerCopy,
  Pack,
  readBookPath,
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
import { bookProgress, summarize, type VerseRow } from "../progress/rows.ts";
import { readProgress } from "../progress/store.ts";
import * as styles from "../Read.module.less";
import { bookFrames, markState, Page, stateSym, usePack } from "./parts.tsx";

/** Every book of the pack in canonical Bible order. */
export function readIndexBooks(pack: Pack): BookInfo[] {
  return [...pack.info.books];
}

/**
 * `/read`: the whole-Bible counter, the book to go on with, and every book in Bible order with its chapters done and its
 * verses typed (ISC-13, ISC-99, ISC-102, ISC-108). A verse typed in any translation counts, here as in the counter.
 */
export function ReadIndexPage(): ReactNode {
  const pack = usePack();
  const view = useBibleView(readProgress, pack);
  const [oldTestament, newTestament] = view.count.testaments;

  return (
    <Page>
      <PageName>{readCopy.indexTitle}</PageName>
      <BandAside>
        <p>{readCopy.indexIntro}</p>
      </BandAside>

      <BibleCounter view={view} size="line" />

      <OfferCard pack={pack} view={view} />

      <Testament testament={oldTestament} legend={<BookMarkLegend />} />
      <Testament testament={newTestament} />
    </Page>
  );
}

function Testament({
  testament: { id, typed, total, books },
  legend,
}: {
  readonly testament: TestamentCount;
  readonly legend?: ReactNode;
}): ReactNode {
  const name = challengeCopy.testament[id];
  return (
    <div className="gt-stack" data-gt-testament={id}>
      <div className="gt-row">
        <Heading
          label={`${books.length} books · ${challengeCopy.versesTyped(typed, total)}`}
        >
          {name}
        </Heading>
        {legend}
      </div>
      <ul className={clsx("gt-books", styles.books)} aria-label={name}>
        {books.map((count) => (
          <BookItem key={count.book.id} count={count} />
        ))}
      </ul>
    </div>
  );
}

/** The book Continue goes to, at the top of the page. */
function OfferCard({
  pack,
  view,
}: {
  readonly pack: Pack;
  readonly view: BibleView;
}): ReactNode {
  const { next } = view;
  if (next == null) {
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
  return <NextBook pack={pack} view={view} next={next} />;
}

/** A book's rows in every translation, as rows of the active one: what the counter goes by. */
function rowsInAny(pack: Pack, bookId: string): VerseRow[] {
  return [...Pack.ALL]
    .flatMap(({ id }) => readProgress.view(id).rows)
    .filter(({ book }) => book === bookId)
    .map((row) => ({ ...row, pack: pack.id }));
}

function NextBook({
  pack,
  view,
  next: { book, chapter },
}: {
  readonly pack: Pack;
  readonly view: BibleView;
  readonly next: NextVerse;
}): ReactNode {
  const rows = rowsInAny(pack, book.id);
  const progress = bookProgress(rows, pack, book);
  const summary = summarize(rows);
  const { typed, total } = progress.chapters[chapter - 1];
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
          {readCopy.versesTyped(typed, total)} in chapter {chapter} ·{" "}
          {chaptersDone}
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
        <ContinueLink view={view} className={styles.resumeBtn} />
      </div>
    </article>
  );
}

function BookItem({
  count: { book, mark, typed, total, chaptersDone, chaptersTotal },
}: {
  readonly count: BookCount;
}): ReactNode {
  const state = markState(typed, total);
  return (
    <li data-gt-book={book.id}>
      <Link className="gt-book" data-state={mark} to={readBookPath(book.id)}>
        <span data-gt-mark={state}>
          <Sym name={stateSym(state)} />
        </span>
        <b>{book.name}</b>
        <small>
          {book.id === featuredBookId && (
            <span className={styles.srOnly}>{readCopy.featured} </span>
          )}
          {challengeCopy.chapters(chaptersDone, chaptersTotal)}
          <span className={styles.srOnly}>
            {" "}
            done
            {state === "partial" && ", in progress"}
          </span>
          <br />
          <span data-gt="book-verses">
            {challengeCopy.verses(typed, total)}
          </span>
          <span className={styles.srOnly}> typed</span>
        </small>
      </Link>
    </li>
  );
}
