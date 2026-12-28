import {
  ContinueLink,
  findNextVerse,
  formatCount,
  ProgressFailed,
  useBibleView,
  versePath,
  Waiting,
  waitText,
} from "@gutentype/challenge";
import {
  GutentypePaths,
  Pack,
  readChapterPath,
  translationLabel,
} from "@gutentype/content";
import {
  BandAside,
  Heading,
  PageName,
  Readout,
  Readouts,
  Sym,
} from "@gutentype/ink";
import { clsx } from "clsx";
import { type ReactNode } from "react";
import { Link, useParams } from "react-router";
import { readCopy, summaryText } from "../copy.ts";
import {
  bookProgress,
  countedRows,
  isBookDone,
  summarize,
} from "../progress/rows.ts";
import { readProgress, useReadProgress } from "../progress/store.ts";
import * as styles from "../Read.module.less";
import { shareCardFor } from "../share/card.ts";
import { ShareCardView } from "../share/ShareCardView.tsx";
import {
  BibleStanding,
  bookRows,
  kitState,
  markState,
  Page,
  StateLegend,
  stateSym,
  typedElsewhere,
  usePack,
} from "./parts.tsx";

/**
 * `/read/:book`: the book's chapters with a done mark each, and the book's speed and accuracy (ISC-17, ISC-59). All of it
 * takes a verse typed in any translation, as `/read` does; only the finished-book card is one translation's.
 */
export function ReadBookPage(): ReactNode {
  const { book: bookId = "" } = useParams();
  const pack = usePack();
  const info = pack.book(bookId);
  const { rows } = useReadProgress(pack);
  const view = useBibleView(readProgress, pack);
  if (info == null) {
    return (
      <Page>
        <p className="gt-lead">
          {readCopy.noSuchBook(bookId, translationLabel(pack))}
        </p>
        <nav className="gt-crumbs" aria-label="Breadcrumb">
          <Link to={GutentypePaths.read}>
            <Sym name="left" />
            {readCopy.allBooks}
          </Link>
        </nav>
      </Page>
    );
  }
  // Read from the rows, which until then may be only some of them.
  const { complete = false, pending } = view;
  const progress = bookProgress(rows, pack, info);
  const typedRows = complete ? bookRows(info.id) : [];
  const summary = summarize(countedRows(typedRows, pack));
  const { speed, accuracy } = summaryText(summary);
  const card =
    complete && progress.done
      ? shareCardFor(rows, pack, info.id, view.count)
      : null;
  const count = view.count.books.find(({ book }) => book.id === info.id)!;
  // Where the front page goes on, when that is in this book; else where this book does.
  const next =
    view.next?.book.id === info.id
      ? view.next
      : complete && count.mark === "work"
        ? findNextVerse(typedRows, pack)
        : null;
  // Finished for the counter, with no card: verses of it were typed in another translation.
  const finished = complete && card == null && count.mark === "done";
  const finishedIn =
    [...Pack.ALL].find((pack) => isBookDone(typedRows, pack, info.id)) ?? null;

  return (
    <Page>
      <nav className="gt-crumbs" aria-label="Breadcrumb">
        <Link to={GutentypePaths.read}>
          <Sym name="left" />
          {readCopy.allBooks}
        </Link>
      </nav>
      <PageName>{info.name}</PageName>
      <BandAside>
        <p className="gt-band__stats">
          {pending ? (
            <Waiting view={view} />
          ) : (
            <>
              <span data-gt="book-count">
                <b>{formatCount(count.typed)}</b> of {formatCount(count.total)}{" "}
                verses typed
              </span>
              <br />
              <b>{count.chaptersDone}</b> of {count.chaptersTotal}{" "}
              {count.chaptersTotal === 1 ? "chapter" : "chapters"} done
              <br />
              <BibleStanding view={view} />
            </>
          )}
        </p>
      </BandAside>

      <ProgressFailed view={view} />

      {card != null ? (
        <ShareCardView card={card} />
      ) : (
        <div className="gt-row">
          <Readouts>
            <Readout large={true} name={readCopy.speed} value={speed} />
            <Readout large={true} name={readCopy.accuracy} value={accuracy} />
          </Readouts>
          {!complete && next == null && (
            <ContinueLink
              view={{ ...view, pending: true }}
              className={styles.resumeBtn}
            />
          )}
          {next != null && (
            <ContinueLink
              view={{ ...view, next }}
              className={styles.resumeBtn}
            />
          )}
          {complete && next == null && count.mark === "new" && (
            <Link
              className={clsx(
                "gt-btn gt-btn--main gt-btn--lg",
                styles.resumeBtn,
              )}
              to={versePath(info.id, 1, 1)}
            >
              {readCopy.startAt(info.name)}
            </Link>
          )}
        </div>
      )}

      {finished && (
        <div className={clsx("gt-notice", styles.doneNotice)} role="status">
          <span>
            <Sym name="tick" />{" "}
            {finishedIn != null
              ? readCopy.finishedIn(info.name, translationLabel(finishedIn))
              : readCopy.finishedAcross(info.name)}
          </span>
          <ContinueLink view={view} className={styles.resumeBtn} />
        </div>
      )}

      <div className="gt-stack">
        <div className="gt-row">
          <Heading
            label={
              !complete || count.typed === progress.typed
                ? `${info.chapters.length} ${info.chapters.length === 1 ? "chapter" : "chapters"}`
                : readCopy.typedInPack(
                    progress.typed,
                    progress.total,
                    pack.info.short,
                  )
            }
          >
            {readCopy.chaptersLabel}
          </Heading>
          <StateLegend />
        </div>
        <ol className="gt-chaps" aria-label={readCopy.chaptersLabel}>
          {count.chapters.map((counted) => {
            const { chapter, typed, total } = counted;
            if (pending) {
              return (
                <li key={chapter} data-gt-chapter={chapter}>
                  <Link
                    className="gt-chap"
                    data-state="wait"
                    to={readChapterPath(info.id, chapter)}
                  >
                    <span className="gt-chap__top">
                      <b>{chapter}</b>
                    </span>
                    <small>
                      <span className={styles.srOnly}>{waitText(view)}</span>
                      {"\u00a0"}
                    </small>
                  </Link>
                </li>
              );
            }
            const state = markState(typed, total);
            const done = state === "done";
            const elsewhere = complete
              ? typedElsewhere(typedRows, pack, info, counted)
              : null;
            return (
              <li key={chapter} data-gt-chapter={chapter} data-gt-done={done}>
                <Link
                  className="gt-chap"
                  data-state={kitState(state)}
                  to={readChapterPath(info.id, chapter)}
                  title={elsewhere?.line}
                >
                  <span className="gt-chap__top">
                    <b>{chapter}</b>
                    <span data-gt-mark={state}>
                      <Sym name={stateSym(state)} />
                    </span>
                  </span>
                  <small>
                    {done
                      ? (elsewhere?.mark ?? readCopy.done)
                      : typed > 0
                        ? readCopy.inProgress(typed, total)
                        : readCopy.verseCount(total)}
                  </small>
                </Link>
              </li>
            );
          })}
        </ol>
      </div>
    </Page>
  );
}
