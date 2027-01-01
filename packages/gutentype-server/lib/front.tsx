import { versePath } from "@gutentype/challenge/lib/bible-count.ts";
import {
  type BibleCount,
  type BookCount,
  type NextVerse,
} from "@gutentype/challenge/lib/contract.ts";
import { challengeCopy, formatCount } from "@gutentype/challenge/lib/copy.ts";
import { scoreCopy } from "@gutentype/challenge/lib/score/copy.ts";
import { yearCopy } from "@gutentype/challenge/lib/year/year-copy.ts";
import { readBookPath, translationLabel } from "@gutentype/content";
import { Pages, usePageData } from "@keybr/pages-shared";
import { type CSSProperties, type ReactNode } from "react";

/*
 * The front page before the browser app draws it. The app's own parts pull in stylesheets, which the server cannot
 * load, so their markup is written out here; server-pages.test.ts holds the two to the same HTML, and nothing jumps
 * when the app takes over.
 *
 * `known` is false when signed out: only the browser knows what was typed there, and in which translation. The page then
 * waits as the app does. The size of the challenge is on it for whoever runs no script, and otherwise unseen
 * (`gt-front--held`).
 */
type FrontProps = {
  readonly count: BibleCount;
  readonly next: NextVerse | null;
  readonly known: boolean;
};

export function FrontBand({ count, next, known }: FrontProps): ReactNode {
  const { typed, total } = count;
  return (
    <div
      className={known ? "gt-wrap gt-front" : "gt-wrap gt-front gt-front--held"}
    >
      <div className="gt-front__count">
        <h1 className="gt-kicker">{challengeCopy.title}</h1>
        <div className="gt-bible gt-bible--lead">
          <div className="gt-bible__n">
            <b>{formatCount(typed === 0 ? total : typed)}</b>{" "}
            <span>
              {typed === 0
                ? challengeCopy.toType
                : challengeCopy.ofTotalTyped(total)}
            </span>
          </div>
          <div className="gt-bible__parts">
            {known ? (
              <>
                {typed === 0 && <>{challengeCopy.nothingTyped} · </>}
                {challengeCopy.books(count.booksDone, count.booksTotal)} ·{" "}
                {challengeCopy.chapters(
                  count.chaptersDone,
                  count.chaptersTotal,
                )}
              </>
            ) : (
              <Waiting />
            )}
          </div>
        </div>
        <p className="gt-front__pack" data-gt="label">
          {translationLabel(count.pack)}
        </p>
      </div>
      <ScoreWaiting />
      <div className="gt-front__go">
        <Go next={next} known={known} />
        <TodayWaiting />
      </div>
    </div>
  );
}

/** The words of the waiting state, as the app draws them. */
export const Waiting = () => (
  <span className="gt-wait">{challengeCopy.loading}</span>
);

/** The score readout before the browser reads its store, matching `<ScoreReadout view={{ state: "pending" }} />`. */
const ScoreWaiting = () => (
  <div className="gt-score gt-score--line" data-gt="score" aria-busy="true">
    <span className="gt-score__n">
      <b aria-hidden="true">–</b> <span>{scoreCopy.label}</span>
    </span>{" "}
    <span className="gt-score__parts">
      <span className="gt-wait">{scoreCopy.pending}</span>
    </span>
  </div>
);

/** Today's minutes and the streak are the browser's to tell: their place, unseen, as the app keeps it until then. */
const TodayWaiting = () => (
  <div className="gt-side" data-gt="today-side" aria-busy="true">
    <p className="gt-side__streak">{"\u00a0"}</p>
    <div className="gt-goal">
      <span className="gt-label">{"\u00a0"}</span>
      <div className="gt-goal__bar" aria-hidden="true" />
    </div>
  </div>
);

/** Continue, Start or, while it is not known which, the way to every book. */
export function Go({
  next,
  known,
}: Pick<FrontProps, "next" | "known">): ReactNode {
  const { locale } = usePageData();
  const classes = "gt-btn gt-btn--main gt-btn--lg gt-go";
  if (!known || next == null) {
    return (
      <a
        className={known ? classes : `${classes} gt-go--pending`}
        href={Pages.intlPath("/read", locale)}
      >
        {known ? challengeCopy.allBooks : challengeCopy.anyBook}
      </a>
    );
  }
  const { kind, book, chapter, verse } = next;
  const text =
    kind === "start" ? challengeCopy.startAt : challengeCopy.continueAt;
  return (
    <a
      className={classes}
      href={Pages.intlPath(versePath(book.id, chapter, verse), locale)}
    >
      {text(book.name, chapter, verse)}
    </a>
  );
}

export function FrontShelf({
  count,
  known,
}: Pick<FrontProps, "count" | "known">): ReactNode {
  return (
    <div className="gt-stack" data-gt="bible-shelf">
      {count.testaments.map(({ id, typed, total, books }, i) => (
        <section key={id} className="gt-stack">
          <div className="gt-row">
            <div className="gt-head">
              <h2 className="gt-h2">{challengeCopy.testament[id]}</h2>
              <span className="gt-label">
                {known ? challengeCopy.verses(typed, total) : <Waiting />}
              </span>
            </div>
            {i === 0 && (
              <ul className="gt-legend">
                <li>
                  <Sym name="tick" />
                  {challengeCopy.mark.done}
                </li>
                <li>
                  <Sym name="half" />
                  {challengeCopy.mark.work}
                </li>
                <li>
                  <span className="gt-spine-key" aria-hidden="true" />
                  {challengeCopy.mark.new}
                </li>
              </ul>
            )}
          </div>
          <ul className="gt-shelf" aria-label={challengeCopy.testament[id]}>
            {books.map((book) => (
              <Spine key={book.book.id} count={book} known={known} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/**
 * Bible in a Year, as the app offers it. Signed out, only the browser knows whether someone has joined, so it is held
 * back as the count is. For an account that has, its place is kept: which day it is depends on where they are.
 */
export function YearOffer({
  href,
  joined,
}: {
  readonly href: string;
  /** Null when signed out. */
  readonly joined: boolean | null;
}): ReactNode {
  return (
    <section
      className={
        joined === false ? "gt-year gt-card" : "gt-year gt-card gt-year--held"
      }
      data-gt="year-card"
      data-joined={joined ? "yes" : "no"}
    >
      <div className="gt-year__text">
        <div className="gt-head">
          <h2 className="gt-h2 gt-h2--sm">{yearCopy.title}</h2>
        </div>
        <p>{yearCopy.offer}</p>
      </div>
      <a className="gt-btn gt-btn--lg" href={href}>
        {yearCopy.see}
      </a>
    </section>
  );
}

/** The way to Learn, as the app draws it, there from the first moment. */
export function LearnLink({
  isNew,
  href,
}: {
  readonly isNew: boolean;
  readonly href: string;
}): ReactNode {
  return (
    <div className="gt-front__learn" data-gt="learn-link">
      <p>{isNew ? challengeCopy.learnIfNew : challengeCopy.learn}</p>
      <a className="gt-btn gt-btn--lg" href={href}>
        {isNew ? challengeCopy.startLearn : challengeCopy.openLearn}
      </a>
    </div>
  );
}

/** One book, as wide and as tall as the app's shelf draws it. */
function Spine({
  count,
  known,
}: {
  readonly count: BookCount;
  readonly known: boolean;
}): ReactNode {
  const { locale } = usePageData();
  const { book, mark, typed, total, chaptersDone, chaptersTotal } = count;
  const chapters = challengeCopy.chaptersDone(chaptersDone, chaptersTotal);
  const size = {
    "--grow": Math.round(total ** 0.55),
    "--tall": `${Math.round(136 + 44 * Math.min(1, Math.sqrt(total / 1600)))}px`,
  } as CSSProperties;
  if (!known) {
    return (
      <li style={size} data-gt-book={book.id}>
        <a
          className="gt-spine"
          data-state="wait"
          title={book.name}
          aria-label={`${book.name}, ${challengeCopy.loading}`}
          href={Pages.intlPath(readBookPath(book.id), locale)}
        >
          <b>{book.name}</b>
        </a>
      </li>
    );
  }
  return (
    <li style={size} data-gt-book={book.id}>
      <a
        className="gt-spine"
        data-state={mark}
        style={{ "--c": typed / total } as CSSProperties}
        title={`${book.name}: ${chapters}`}
        aria-label={`${book.name}, ${challengeCopy.mark[mark]}, ${chapters}`}
        href={Pages.intlPath(readBookPath(book.id), locale)}
      >
        <b>{book.name}</b>
        {mark !== "new" && <Sym name={mark === "done" ? "tick" : "half"} />}
      </a>
    </li>
  );
}

const Sym = ({ name }: { readonly name: "tick" | "half" }) => (
  <span className="gt-sym" data-sym={name} aria-hidden="true" />
);
