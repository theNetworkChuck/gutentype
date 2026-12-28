import { type BookInfo, type Pack } from "@gutentype/content";
import { type Frame } from "@gutentype/ink";
import { type StripBook } from "./strip.ts";

/*
 * The contract of `@gutentype/challenge`: what the front page, Read and Profile build against. It only grows.
 *
 * On a page:
 *
 *   const view = useBibleView(readProgress, pack);      // readProgress from @gutentype/read
 *   <BibleCounter view={view} />                         the number, "lead" (front page) or "line" (Read, Profile)
 *   <BibleStrip view={view} />                           all 66 books in one line, under the counter
 *   <ContinueLink view={view} />                         Continue, or Start for a new person
 *   <BibleShelf view={view} />                           all 66 books standing on two shelves
 *   <ByBookList view={view} />                           by testament and by book, in Bible order
 *
 * Without React: `countBible(rows, pack)` and `findNextVerse(rows, pack)`, with `rows` from EVERY pack, not only the
 * active one. No page keeps arithmetic of its own (ISC-99).
 *
 * The package imports nothing from `@gutentype/read`, because Read imports it. The server and the share card's drawing
 * import `@gutentype/challenge/lib/copy.ts` and `@gutentype/challenge/lib/bible-count.ts` directly: neither pulls in a
 * stylesheet. Tests import `@gutentype/challenge/lib/fixtures.ts`: `newPersonRows()` and `fortyDaysRows()`.
 *
 * Ink classes the parts draw with (`gutentype-ink/lib/styles/challenge.less`): `gt-bible` (counter), `gt-go` (Continue),
 * `gt-shelf` and `gt-spine` (shelves), `gt-bybook` (list), `gt-spine-key` (the legend's empty spine).
 */

/** What the counter reads of a finished verse. Read's `VerseRow` is one. */
export type TypedVerse = {
  readonly pack: string;
  readonly book: string;
  readonly chapter: number;
  readonly verse: number;
  /** When it was typed, epoch milliseconds. */
  readonly ts: number;
};

/** Finished, in progress or not started: the ink kit's own three states. */
export type BookMark = Frame;

/** Verses typed out of the verses the active pack can be typed in. `typed` never passes `total`. */
export type VerseTally = {
  readonly typed: number;
  readonly total: number;
};

export type ChapterCount = VerseTally & {
  /** From 1. */
  readonly chapter: number;
  readonly mark: BookMark;
};

export type BookCount = VerseTally & {
  readonly book: BookInfo;
  readonly mark: BookMark;
  /** In order; they sum to the book. */
  readonly chapters: readonly ChapterCount[];
  readonly chaptersDone: number;
  readonly chaptersTotal: number;
};

export type TestamentId = "old" | "new";

export type TestamentCount = VerseTally & {
  readonly id: TestamentId;
  readonly booksDone: number;
  /** In Bible order. */
  readonly books: readonly BookCount[];
};

/** The whole-Bible counter (ISC-99, ISC-100) and its breakdown (ISC-108). The parts sum to the whole. */
export type BibleCount = VerseTally & {
  readonly pack: Pack;
  readonly booksDone: number;
  readonly booksTotal: number;
  readonly chaptersDone: number;
  readonly chaptersTotal: number;
  /** Old, then New. */
  readonly testaments: readonly TestamentCount[];
  /** All 66, in Bible order. */
  readonly books: readonly BookCount[];
};

/**
 * Where Continue goes (ISC-102): the first verse not typed yet, in any translation, of the chapter typed last. When
 * that chapter is finished, the next open chapter of the same book, then the book `offeredBook` offers.
 */
export type NextVerse = {
  /** "start" for a person who has typed nothing: John 1:1. */
  readonly kind: "start" | "continue";
  readonly book: BookInfo;
  readonly chapter: number;
  readonly verse: number;
};

export type BibleView = {
  readonly count: BibleCount;
  /** Null when every verse is typed. */
  readonly next: NextVerse | null;
  /** True until the first rows are read; the parts then hold their place and show no number. */
  readonly pending: boolean;
};

/** Where the rows come from. Read's `readProgress` store is one. */
export type VerseSource = {
  load(pack: string): Promise<void>;
  view(pack: string): {
    readonly rows: readonly TypedVerse[];
    readonly loading: boolean;
  };
  readonly subscribe: (listener: () => void) => () => void;
};

/** `useBibleView(source, pack)`: loads the rows of every pack and stays live as verses are finished. */
export type UseBibleView = (source: VerseSource, pack: Pack) => BibleView;

export type CountBible = (
  rows: readonly TypedVerse[],
  pack: Pack,
) => BibleCount;

export type FindNextVerse = (
  rows: readonly TypedVerse[],
  pack: Pack,
) => NextVerse | null;

/**
 * The counter readout. "lead" is the front page's full-size number and belongs on the dark band; "line" is one line for
 * the top of Read and Profile, on the band or on the page. Its root carries `data-gt="bible-counter"`, `data-typed` and
 * `data-total`, so a flow can compare pages.
 */
export type BibleCounterProps = {
  readonly view: BibleView;
  readonly size?: "lead" | "line";
};

/**
 * The Continue control, a link to the chapter, root `data-gt="continue"`. It also carries the verse in the router's
 * location state: the chapter page reads it with `verseFromState(location.state)` and opens there, because the first
 * verse open in the active translation can be one already typed in another.
 */
export type ContinueLinkProps = {
  readonly view: BibleView;
  readonly className?: string;
};

/** Both testaments, each a heading with its count over a shelf of books; root `data-gt="bible-shelf"`. */
export type BibleShelfProps = { readonly view: BibleView };

/**
 * Both testaments, each a heading with its count over one row a book; root `data-gt="by-book"`. It lists the books
 * started, with a button that shows the rest; `all` lists every book and draws no button. Its headings are `h3`: the page
 * puts an `h2` over it.
 */
export type ByBookListProps = {
  readonly view: BibleView;
  readonly all?: boolean;
};

/** What the three marks mean; "spine" shows the outlined book the shelf uses for not started. */
export type BookMarkLegendProps = { readonly open?: "ring" | "spine" };

/**
 * All 66 books in one line; root `data-gt="bible-strip"`, ink class `gt-ribbon`. In a `gt-tally` it stands under a
 * "line" counter.
 */
export type BibleStripProps = { readonly view: BibleView };

/** The same from a share link's own fields. */
export type BookStripProps = {
  readonly books: readonly StripBook[];
  /** The book the card is for. */
  readonly here?: string;
  /** Nothing is known yet: no mark, and nothing said. */
  readonly waiting?: boolean;
};

/** What a finished book's card says of the whole Bible (ISC-109). */
export type ShareStanding = VerseTally & {
  /** The strip, one digit a book (`writeStrip`); a link without it shows the verses alone. */
  readonly books?: string;
};
