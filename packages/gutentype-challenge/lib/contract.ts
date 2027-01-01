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
 *   <Waiting view={view} />                              in place of your own number while `view.pending`
 *   <ProgressFailed view={view} />                       where there is no BibleCounter, which draws it itself
 *
 * Without React: `countBible(rows, pack)` and `findNextVerse(rows, pack)`, with `rows` from EVERY pack, not only the
 * active one. No page keeps arithmetic of its own (ISC-99).
 *
 * The package imports nothing from `@gutentype/read`, because Read imports it. The server and the share card's drawing
 * import `@gutentype/challenge/lib/copy.ts` and `@gutentype/challenge/lib/bible-count.ts` directly: neither pulls in a
 * stylesheet. Tests import `@gutentype/challenge/lib/fixtures.ts`: `newPersonRows()` and `fortyDaysRows()`.
 *
 * Ink classes the parts draw with (`gutentype-ink/lib/styles/challenge.less`): `gt-bible` (counter), `gt-go` (Continue),
 * `gt-shelf` and `gt-spine` (shelves), `gt-bybook` (list), `gt-spine-key` (the legend's empty spine), `gt-wait` (the words of the
 * waiting state) and `data-state="wait"` (a dashed outline: a book or a chapter whose mark is not known yet).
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
 * that chapter is finished, the next open chapter of the same book, then the book `offeredBook` offers, from the
 * chapter typed last there.
 */
export type NextVerse = {
  /** "start" for a person who has typed nothing: John 1:1. */
  readonly kind: "start" | "continue";
  readonly book: BookInfo;
  readonly chapter: number;
  readonly verse: number;
};

/** Single verses, for Bible in a Year, whose days do not end where chapters do. */
export type VerseMarks = {
  /** Typed in any translation and not left out by the active one. */
  has(book: string, chapter: number, verse: number): boolean;
};

export type BibleView = {
  readonly count: BibleCount;
  /** Null when every verse is typed, and while `pending`. */
  readonly next: NextVerse | null;
  /**
   * True while nothing is known: the count is then empty and is not the person's. The parts hold their place, say that
   * they wait and show no number.
   */
  readonly pending: boolean;
  /**
   * Every source has answered: this browser's verses of every translation and, signed in, the account's. Until then a
   * view that is not `pending` is what the server counted, and the store's own rows may be only some of them.
   */
  readonly complete?: boolean;
  /** Which verses are typed, in any translation. Only once every source has answered. */
  readonly typed?: VerseMarks;
  /** The account's verses could not be read. `retry` asks again. */
  readonly failed?: boolean;
  readonly retry?: () => void;
};

/** Where the rows come from. Read's `readProgress` store is one. */
export type VerseSource = {
  load(pack: string): Promise<void>;
  view(pack: string): {
    readonly rows: readonly TypedVerse[];
    /** Until every source has answered; `rows` may be only some of them. */
    readonly loading: boolean;
    /** A source did not answer: `rows` may be only some of them for good. */
    readonly failed?: boolean;
  };
  readonly subscribe: (listener: () => void) => () => void;
  /** Asks again for what failed. */
  retry?(): void;
  /** What the server counted for this person, as `writeServed` wrote it. */
  served?(): string | null;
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
 * The Continue control, a link to the verse, root `data-gt="continue"`. The verse is in the address (`versePath`), so
 * the server's link, a new tab and a copied one open it too: the chapter page reads it with `verseFromQuery`.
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

/** In place of a number not known yet: "Counting verses", or "Not loaded" once that failed. */
export type WaitingProps = { readonly view: Pick<BibleView, "failed"> };

/** Says that the progress could not be loaded, with a button to try again; nothing unless `view.failed`. */
export type ProgressFailedProps = { readonly view: BibleView };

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
