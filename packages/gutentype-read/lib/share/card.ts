import {
  type BibleCount,
  type BookCount,
  countBible,
  readStrip,
  type ShareStanding,
  standingText,
  type VerseTally,
  writeStrip,
} from "@gutentype/challenge";
import {
  isShareDate,
  maxShareWpm,
  parseShareLink,
  shareCardFields,
} from "@gutentype/challenge/lib/share-link.ts";
import {
  countOnce,
  GutentypePaths,
  Pack,
  sharePictureVersion,
  siteName,
  translationLabel,
} from "@gutentype/content";
import {
  isBookDone,
  isChapterDone,
  rowsOf,
  summarize,
  type VerseRow,
} from "../progress/rows.ts";
import { type ReadProgressStore } from "../progress/store.ts";

export { shareCardFields };

/**
 * The finished-book card (ISC-18). Exactly these fields, all public: no name, email or id ever (ISC-55). The share URL
 * carries them itself, so nothing is stored for anyone.
 */
export type ShareCard = {
  /** Pack id, e.g. `bsb`. */
  readonly pack: string;
  /** Book id, e.g. `john`. */
  readonly book: string;
  /** Average speed in words per minute (Keybr's five characters per word), rounded. */
  readonly wpm: number;
  /** Average accuracy in whole percent, rounded down so 100 means no mistakes. */
  readonly acc: number;
  /** The day the last verse was typed, `YYYY-MM-DD` in the reader's time zone. */
  readonly date: string;
  /** Verses typed out of the whole Bible's total, and the strip (ISC-109); null on a link made before the card had them. */
  readonly bible: ShareStanding | null;
};

function localDate(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The card for a finished book, with the whole-Bible counter as it stands, or null while any verse is left. */
export function shareCardFor(
  rows: readonly VerseRow[],
  pack: Pack,
  bookId: string,
  {
    typed,
    total,
    books,
  }: VerseTally & { readonly books?: readonly BookCount[] },
): ShareCard | null {
  const info = pack.book(bookId);
  if (info == null || !isBookDone(rows, pack, bookId, info)) return null;
  const bookRows = rowsOf(rows, pack, bookId);
  const summary = summarize(bookRows)!;
  const last = Math.max(...bookRows.map((r) => r.ts));
  // The server's count can be older than this book's last verse: a strip without the book finished is left out.
  const strip = books && readStrip(writeStrip(books), pack, bookId);
  return {
    pack: pack.id,
    book: bookId,
    wpm: Math.min(maxShareWpm, Math.round(summary.speed / 5)),
    acc: Math.max(0, Math.min(100, Math.floor(summary.accuracy * 100 + 1e-9))),
    date: localDate(last),
    // A book is finished, so none typed is a count not known yet: the card then does without.
    bible: typed > 0 ? { typed, total, ...(strip && { books: strip }) } : null,
  };
}

export function shareQuery(card: ShareCard): string {
  const values = { ...card, ...card.bible };
  const query = new URLSearchParams();
  for (const field of shareCardFields) {
    const value = values[field];
    if (value != null) {
      query.set(field, String(value));
    }
  }
  return query.toString();
}

/** `/share?pack=…&book=…&wpm=…&acc=…&date=…&typed=…&total=…&books=…` */
export function sharePath(card: ShareCard): string {
  return `${GutentypePaths.share}?${shareQuery(card)}`;
}

/** `/share.png?…`, the same card as an image (rendered by the server for Open Graph). */
export function sharePngPath(card: ShareCard): string {
  return `${GutentypePaths.sharePng}?${shareQuery(card)}&v=${sharePictureVersion}`;
}

export function shareUrl(
  card: ShareCard,
  origin: string = globalThis.location?.origin ?? "",
): string {
  return `${origin.replace(/\/+$/, "")}${sharePath(card)}`;
}

/**
 * Reads a card from a share URL's query, as the server does; null unless its first five fields are present and real.
 * Extra fields are dropped, and so is a standing that is not one: the card then shows without it, as an older link's does.
 */
export function parseShareCard(
  search: string | URLSearchParams,
): ShareCard | null {
  const card = parseShareLink(new URLSearchParams(search));
  return card && { ...card, pack: card.pack.id, book: card.book.id };
}

const months = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export type ShareCardText = {
  readonly site: string;
  readonly heading: string;
  readonly book: string;
  readonly translation: string;
  readonly speed: string;
  readonly accuracy: string;
  readonly date: string;
  /** Null on an older link's card. */
  readonly standing: string | null;
};

/** The words on the card. Plain facts; the book and the translation are the only scripture framing. */
export function shareCardText(card: ShareCard): ShareCardText | null {
  const pack = Pack.ALL.find((p) => p.id === card.pack);
  const book = pack?.book(card.book);
  if (pack == null || book == null || !isShareDate(card.date)) return null;
  const [y, m, d] = card.date.split("-").map(Number);
  return {
    site: siteName,
    heading: "Book finished",
    book: book.name,
    translation: translationLabel(pack),
    speed: `${card.wpm} wpm`,
    accuracy: `${card.acc}% accuracy`,
    date: `${months[m - 1]} ${d}, ${y}`,
    standing: card.bible && standingText(card.bible),
  };
}

export type FinishedVerse = {
  /** The verse's chapter is now done. */
  readonly chapterDone: boolean;
  /** This verse was the last one left in the book. */
  readonly bookFinished: boolean;
  /** The book's card whenever the book is done (also on a retyped verse of a finished book). */
  readonly card: ShareCard | null;
};

/**
 * Records a finished verse and says what it completed. Finishing a book bumps the anonymous `book-finished` counter
 * once for that book (CONTRACTS § 4); retyping verses of a finished book never counts again.
 */
export function finishVerse(
  store: ReadProgressStore,
  row: VerseRow,
  pack: Pack,
): FinishedVerse {
  const wasDone = isBookDone(store.rows(pack.id), pack, row.book);
  store.record(row);
  const rows = store.rows(pack.id);
  const chapterDone = isChapterDone(rows, pack, row.book, row.chapter);
  const bookDone = isBookDone(rows, pack, row.book);
  const bookFinished = bookDone && !wasDone;
  if (bookFinished) {
    countOnce("book-finished", row.book);
  }
  return {
    chapterDone,
    bookFinished,
    card: bookDone
      ? shareCardFor(rows, pack, row.book, standingIn(store, pack))
      : null,
  };
}

/** The whole-Bible counter over the rows of every translation. */
function standingIn(store: ReadProgressStore, pack: Pack): BibleCount {
  const rows = [...Pack.ALL].flatMap(({ id }) => store.rows(id));
  return countBible(rows, pack);
}
