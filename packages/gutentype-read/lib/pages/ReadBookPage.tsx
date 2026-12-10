import {
  GutentypePaths,
  readChapterPath,
  translationLabel,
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
import { type ReactNode } from "react";
import { Link, useParams } from "react-router";
import { readCopy, summaryText } from "../copy.ts";
import {
  bookProgress,
  nextUntypedVerse,
  rowsOf,
  summarize,
} from "../progress/rows.ts";
import { useReadProgress } from "../progress/store.ts";
import { shareCardFor } from "../share/card.ts";
import { ShareCardView } from "../share/ShareCardView.tsx";
import {
  bookFrames,
  kitState,
  markState,
  Page,
  StateLegend,
  stateSym,
  usePack,
} from "./parts.tsx";

/** `/read/:book`: the book's chapters with a done mark each, and the book's speed and accuracy (ISC-17, ISC-59). */
export function ReadBookPage(): ReactNode {
  const { book: bookId = "" } = useParams();
  const pack = usePack();
  const info = pack.book(bookId);
  const { rows, loading } = useReadProgress(pack);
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
  const progress = bookProgress(rows, pack, info);
  const summary = summarize(rowsOf(rows, pack, info.id));
  const { speed, accuracy } = summaryText(summary);
  const next = nextUntypedVerse(rows, pack, info.id, info);
  const card = progress.done ? shareCardFor(rows, pack, info.id) : null;
  const frames = bookFrames(progress);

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
          <b>{progress.typed}</b> of {progress.total} verses typed
          <br />
          <b>{progress.chaptersDone}</b> of {info.chapters.length} chapters done
        </p>
      </BandAside>

      {card != null ? (
        <ShareCardView card={card} />
      ) : (
        <div className="gt-stack">
          <div className="gt-row">
            <Readouts>
              <Readout large={true} name={readCopy.speed} value={speed} />
              <Readout large={true} name={readCopy.accuracy} value={accuracy} />
              <Readout
                large={true}
                name={readCopy.chaptersLabel}
                value={`${progress.chaptersDone} / ${info.chapters.length}`}
              />
            </Readouts>
            {!loading && next != null && (
              <Link
                className="gt-btn gt-btn--main gt-btn--lg"
                to={readChapterPath(info.id, next.chapter)}
              >
                {progress.typed > 0
                  ? readCopy.continueAt(info.name, next.chapter, next.verse)
                  : readCopy.startAt(info.name)}
              </Link>
            )}
          </div>
          {frames.length <= 36 && (
            <FilmStrip
              frames={frames}
              label={`${info.name}: ${readCopy.chaptersDone(progress.chaptersDone, info.chapters.length)}`}
            />
          )}
        </div>
      )}

      <div className="gt-stack">
        <div className="gt-row">
          <Heading
            label={`${info.chapters.length} ${info.chapters.length === 1 ? "chapter" : "chapters"}`}
          >
            {readCopy.chaptersLabel}
          </Heading>
          <StateLegend />
        </div>
        <ol className="gt-chaps" aria-label={readCopy.chaptersLabel}>
          {progress.chapters.map(({ chapter, typed, total, done }) => {
            const state = markState(typed, total);
            return (
              <li key={chapter} data-gt-chapter={chapter} data-gt-done={done}>
                <Link
                  className="gt-chap"
                  data-state={kitState(state)}
                  to={readChapterPath(info.id, chapter)}
                >
                  <span className="gt-chap__top">
                    <b>{chapter}</b>
                    <span data-gt-mark={state}>
                      <Sym name={stateSym(state)} />
                    </span>
                  </span>
                  <small>
                    {done
                      ? readCopy.done
                      : typed > 0
                        ? readCopy.inProgress(typed, total)
                        : readCopy.notStarted}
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
