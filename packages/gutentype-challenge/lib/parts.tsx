import { GutentypePaths, readBookPath } from "@gutentype/content";
import { fraction, Heading, Sym, type SymName } from "@gutentype/ink";
import { clsx } from "clsx";
import { type CSSProperties, type ReactNode, useState } from "react";
import { Link } from "react-router";
import { versePath } from "./bible-count.ts";
import {
  type BibleCounterProps,
  type BibleShelfProps,
  type BibleView,
  type BookCount,
  type BookMark,
  type BookMarkLegendProps,
  type ByBookListProps,
  type ContinueLinkProps,
  type ProgressFailedProps,
  type TestamentCount,
  type WaitingProps,
} from "./contract.ts";
import { challengeCopy, formatCount } from "./copy.ts";

const symOf: Record<BookMark, SymName> = {
  done: "tick",
  work: "half",
  new: "ring",
};

/** The words alone, for a label. */
export const waitText = ({ failed }: WaitingProps["view"]): string =>
  failed ? challengeCopy.notLoaded : challengeCopy.loading;

/** The one waiting state: words where a number will be. */
export function Waiting({ view }: WaitingProps): ReactNode {
  return <span className="gt-wait">{waitText(view)}</span>;
}

/** The progress could not be loaded, and the way to try again. */
export function ProgressFailed({ view }: ProgressFailedProps): ReactNode {
  return (
    view.failed && (
      <div className="gt-failed" role="status" data-gt="progress-failed">
        <span>
          {view.pending ? challengeCopy.failed : challengeCopy.failedLatest}
        </span>
        <button
          type="button"
          className="gt-btn"
          onClick={() => {
            view.retry?.();
          }}
        >
          {challengeCopy.retry}
        </button>
      </div>
    )
  );
}

/** The whole-Bible counter: the number, what it is out of, and the books and chapters finished. */
export function BibleCounter({
  view,
  size = "lead",
}: BibleCounterProps): ReactNode {
  const { count, pending, failed } = view;
  const { typed, total } = count;
  // The front page of a person who has typed nothing leads with what there is to type.
  const start = size === "lead" && typed === 0;
  return (
    <div
      className={clsx("gt-bible", `gt-bible--${size}`)}
      data-gt="bible-counter"
      data-typed={pending ? undefined : typed}
      data-total={total}
      aria-busy={(pending && !failed) || undefined}
    >
      <div className="gt-bible__n">
        {pending ? (
          <b aria-hidden="true">{"\u00a0"}</b>
        ) : (
          <>
            <b>{formatCount(start ? total : typed)}</b>{" "}
            <span>
              {start ? challengeCopy.toType : challengeCopy.ofTotalTyped(total)}
            </span>
          </>
        )}
      </div>
      <div className="gt-bible__parts">
        {pending ? (
          <Waiting view={view} />
        ) : (
          <>
            {start && <>{challengeCopy.nothingTyped} · </>}
            {challengeCopy.books(count.booksDone, count.booksTotal)} ·{" "}
            {challengeCopy.chapters(count.chaptersDone, count.chaptersTotal)}
          </>
        )}
      </div>
      <ProgressFailed view={view} />
    </div>
  );
}

/** Continue at the next verse, or Start; the way to every book while the rows load and once every verse is typed. */
export function ContinueLink({
  view: { next, pending },
  className,
}: ContinueLinkProps): ReactNode {
  const classes = clsx(
    "gt-btn gt-btn--main gt-btn--lg gt-go",
    pending && "gt-go--pending",
    className,
  );
  if (pending || next == null) {
    return (
      <Link className={classes} to={GutentypePaths.read} data-gt="continue">
        {pending ? challengeCopy.anyBook : challengeCopy.allBooks}
      </Link>
    );
  }
  const { kind, book, chapter, verse } = next;
  const text =
    kind === "start" ? challengeCopy.startAt : challengeCopy.continueAt;
  return (
    <Link
      className={classes}
      to={versePath(book.id, chapter, verse)}
      data-gt="continue"
    >
      {text(book.name, chapter, verse)}
    </Link>
  );
}

/** What the three marks mean. */
export function BookMarkLegend({
  open = "ring",
}: BookMarkLegendProps): ReactNode {
  return (
    <ul className="gt-legend">
      {(["done", "work", "new"] as const).map((mark) => (
        <li key={mark}>
          {mark === "new" && open === "spine" ? (
            <span className="gt-spine-key" aria-hidden="true" />
          ) : (
            <Sym name={symOf[mark]} />
          )}
          {challengeCopy.mark[mark]}
        </li>
      ))}
    </ul>
  );
}

/** All 66 books standing on two shelves: finished ticked, started half-marked, not started outlined. */
export function BibleShelf({ view }: BibleShelfProps): ReactNode {
  return (
    <div className="gt-stack" data-gt="bible-shelf">
      {view.count.testaments.map((testament, i) => (
        <section key={testament.id} className="gt-stack">
          <div className="gt-row">
            <Heading label={versesText(view, testament)}>
              {challengeCopy.testament[testament.id]}
            </Heading>
            {i === 0 && <BookMarkLegend open="spine" />}
          </div>
          <ul
            className="gt-shelf"
            aria-label={challengeCopy.testament[testament.id]}
          >
            {testament.books.map((book) => (
              <Spine key={book.book.id} view={view} count={book} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

const versesText = (
  view: BibleView,
  { typed, total }: TestamentCount,
): ReactNode =>
  view.pending ? <Waiting view={view} /> : challengeCopy.verses(typed, total);

/** One book: the longer it is, the wider and the taller it stands. */
function Spine({
  view,
  count,
}: {
  readonly view: BibleView;
  readonly count: BookCount;
}): ReactNode {
  const { book, mark, typed, total, chaptersDone, chaptersTotal } = count;
  const chapters = challengeCopy.chaptersDone(chaptersDone, chaptersTotal);
  const size = {
    "--grow": Math.round(total ** 0.55),
    "--tall": `${Math.round(136 + 44 * Math.min(1, Math.sqrt(total / 1600)))}px`,
  } as CSSProperties;
  if (view.pending) {
    return (
      <li style={size} data-gt-book={book.id}>
        <Link
          className="gt-spine"
          data-state="wait"
          to={readBookPath(book.id)}
          title={book.name}
          aria-label={`${book.name}, ${waitText(view)}`}
        >
          <b>{book.name}</b>
        </Link>
      </li>
    );
  }
  return (
    <li style={size} data-gt-book={book.id}>
      <Link
        className="gt-spine"
        data-state={mark}
        style={fraction(typed / total)}
        to={readBookPath(book.id)}
        title={`${book.name}: ${chapters}`}
        aria-label={`${book.name}, ${challengeCopy.mark[mark]}, ${chapters}`}
      >
        <b>{book.name}</b>
        {mark !== "new" && <Sym name={symOf[mark]} />}
      </Link>
    </li>
  );
}

/** Verses typed out of each testament's and each book's total, in Bible order (ISC-108). */
export function ByBookList({ view, all = false }: ByBookListProps): ReactNode {
  return (
    <div className="gt-bybook" data-gt="by-book">
      {view.count.testaments.map((testament) => (
        <TestamentList
          key={testament.id}
          view={view}
          testament={testament}
          all={all}
        />
      ))}
    </div>
  );
}

function TestamentList({
  view,
  testament,
  all,
}: {
  readonly view: BibleView;
  readonly testament: TestamentCount;
  readonly all: boolean;
}): ReactNode {
  const [open, setOpen] = useState(all);
  const { id, typed, total, books } = testament;
  const name = challengeCopy.testament[id];
  const shown = open ? books : books.filter(({ mark }) => mark !== "new");
  const { pending } = view;
  return (
    <section className="gt-bybook__part" data-gt-testament={id}>
      <Heading small={true} level="h3">
        {name}
      </Heading>
      <TestamentTotal view={view} testament={testament} />
      {!pending && <Bar value={typed / total} />}
      {shown.length > 0 ? (
        <ul className="gt-bybook__books" aria-label={name}>
          {shown.map((count) => (
            <BookRow key={count.book.id} view={view} count={count} />
          ))}
        </ul>
      ) : (
        !pending && <p className="gt-hint">{challengeCopy.noBookStarted}</p>
      )}
      {!all && !pending && (
        <button
          type="button"
          className="gt-btn"
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
          }}
        >
          {open
            ? challengeCopy.showStarted
            : challengeCopy.showAll(books.length)}
        </button>
      )}
    </section>
  );
}

/** A testament's own number, large, on its own line. */
function TestamentTotal({
  view,
  testament: { typed, total },
}: {
  readonly view: BibleView;
  readonly testament: TestamentCount;
}): ReactNode {
  return (
    <div className="gt-bybook__n">
      {view.pending ? (
        <Waiting view={view} />
      ) : (
        <>
          <b>{formatCount(typed)}</b> {challengeCopy.ofVerses(total)}
        </>
      )}
    </div>
  );
}

function BookRow({
  view,
  count,
}: {
  readonly view: BibleView;
  readonly count: BookCount;
}): ReactNode {
  const { book, mark, typed, total } = count;
  if (view.pending) {
    return (
      <li data-gt-book={book.id}>
        <Link
          className="gt-bybook__book"
          data-state="wait"
          to={readBookPath(book.id)}
        >
          <span />
          <b>{book.name}</b>
          <span />
          <small>
            <Waiting view={view} />
          </small>
        </Link>
      </li>
    );
  }
  return (
    <li data-gt-book={book.id}>
      <Link
        className="gt-bybook__book"
        data-state={mark}
        to={readBookPath(book.id)}
      >
        <Sym name={symOf[mark]} />
        <b>{book.name}</b>
        <Bar value={typed / total} />
        <small>
          {challengeCopy.count(typed, total)}
          <span className="gt-sr"> {challengeCopy.rowRest(mark)}</span>
        </small>
      </Link>
    </li>
  );
}

/** Drawn beside the count it shows, so a screen reader skips it. */
function Bar({ value }: { readonly value: number }): ReactNode {
  return (
    <span className="gt-goal__bar" aria-hidden="true">
      <i style={fraction(value)} />
    </span>
  );
}
