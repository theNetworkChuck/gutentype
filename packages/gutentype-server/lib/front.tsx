import {
  type BibleCount,
  type BookCount,
  type NextVerse,
} from "@gutentype/challenge/lib/contract.ts";
import { challengeCopy, formatCount } from "@gutentype/challenge/lib/copy.ts";
import {
  readBookPath,
  readChapterPath,
  translationLabel,
} from "@gutentype/content";
import { type CSSProperties, type ReactNode } from "react";

/*
 * The front page before the browser app draws it. The app's own parts pull in stylesheets, which the server cannot
 * load, so their markup is written out here; server-pages.test.ts holds the two to the same HTML, and nothing jumps
 * when the app takes over.
 *
 * `known` is false when signed out: only the browser knows what was typed there. The number and the button then wait for
 * the app (`gt-front--held`), and no count of what was typed is claimed: its line says that the verses are being counted.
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
              <span className="gt-front__wait">{challengeCopy.loading}</span>
            )}
          </div>
        </div>
        <p className="gt-front__pack" data-gt="label">
          {translationLabel(count.pack)}
        </p>
      </div>
      <div className="gt-front__go">
        <Go next={known ? next : null} />
      </div>
    </div>
  );
}

function Go({ next }: { readonly next: NextVerse | null }): ReactNode {
  const classes = "gt-btn gt-btn--main gt-btn--lg gt-go";
  if (next == null) {
    return (
      <a className={classes} href="/read">
        {challengeCopy.allBooks}
      </a>
    );
  }
  const { kind, book, chapter, verse } = next;
  const text =
    kind === "start" ? challengeCopy.startAt : challengeCopy.continueAt;
  return (
    <a className={classes} href={readChapterPath(book.id, chapter)}>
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
                {known ? challengeCopy.verses(typed, total) : "\u00a0"}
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
              <Spine key={book.book.id} count={book} />
            ))}
          </ul>
        </section>
      ))}
    </div>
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
function Spine({ count }: { readonly count: BookCount }): ReactNode {
  const { book, mark, typed, total, chaptersDone, chaptersTotal } = count;
  const chapters = challengeCopy.chaptersDone(chaptersDone, chaptersTotal);
  const size = {
    "--grow": Math.round(total ** 0.55),
    "--tall": `${Math.round(136 + 44 * Math.min(1, Math.sqrt(total / 1600)))}px`,
  } as CSSProperties;
  return (
    <li style={size} data-gt-book={book.id}>
      <a
        className="gt-spine"
        data-state={mark}
        style={{ "--c": typed / total } as CSSProperties}
        title={`${book.name}: ${chapters}`}
        aria-label={`${book.name}, ${challengeCopy.mark[mark]}, ${chapters}`}
        href={readBookPath(book.id)}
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
