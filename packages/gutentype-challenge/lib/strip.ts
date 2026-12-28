import { type Pack } from "@gutentype/content";
import { countBible } from "./bible-count.ts";
import {
  type BookCount,
  type BookMark,
  type ShareStanding,
} from "./contract.ts";
import { challengeCopy } from "./copy.ts";

/*
 * The strip of all 66 books, apart from any page: what it knows of a book, how a share link carries it, and its shapes
 * for the share picture, which the browser and the server draw alike. It pulls in no stylesheet.
 */

export type StripBook = {
  readonly id: string;
  /** Verses in the book: how wide its segment is. */
  readonly total: number;
  readonly mark: BookMark;
  /** How much of it is typed, 0..1. */
  readonly part: number;
};

export const stripOf = (books: readonly BookCount[]): readonly StripBook[] =>
  books.map(({ book, mark, typed, total }) => ({
    id: book.id,
    total,
    mark,
    part: typed / total,
  }));

/** A segment's share of the strip: a long book is wider, but not by as much as it is longer. */
export const stripGrow = ({ total }: StripBook): number =>
  Math.round(total ** 0.75);

/** The first book of the New Testament stands a little apart from the Old. */
export const standsApart = ({ id }: StripBook): boolean => id === "matthew";

const marked = (books: readonly StripBook[], mark: BookMark): number =>
  books.filter((book) => book.mark === mark).length;

export const stripLabel = (books: readonly StripBook[]): string =>
  challengeCopy.strip(
    marked(books, "done"),
    books.length,
    marked(books, "work"),
  );

const ninths = ({
  typed,
  total,
}: Pick<BookCount, "typed" | "total">): number =>
  typed === total
    ? 9
    : typed === 0
      ? 0
      : Math.min(8, Math.max(1, Math.round((typed / total) * 9)));

/** One digit a book in Bible order: 0 not started, 9 finished, and between them the ninths typed. */
export const writeStrip = (books: readonly BookCount[]): string =>
  books.map(ninths).join("");

/** The strip in a finished book's share link; null when it is missing or is not one. */
export function readStrip(
  code: string | null,
  { info: { books } }: Pack,
  finished: string,
): string | null {
  return code != null &&
    /^\d+$/.test(code) &&
    code.length === books.length &&
    code[books.findIndex(({ id }) => id === finished)] === "9"
    ? code
    : null;
}

/** Whether so many verses typed in all can be what the strip shows book by book. */
export function stripAgrees(code: string, typed: number, pack: Pack): boolean {
  let [least, most] = [0, 0];
  for (const [i, { total }] of countBible([], pack).books.entries()) {
    const fits = Array.from({ length: total + 1 }, (_, typed) => typed).filter(
      (typed) => ninths({ typed, total }) === Number(code[i]),
    );
    if (fits.length === 0) return false;
    least += fits[0];
    most += fits.at(-1)!;
  }
  return least <= typed && typed <= most;
}

export const stripFrom = (code: string, pack: Pack): readonly StripBook[] =>
  countBible([], pack).books.map(({ book, total }, i) => {
    const digit = Number(code[i]);
    return {
      id: book.id,
      total,
      mark: digit === 9 ? "done" : digit > 0 ? "work" : "new",
      part: digit / 9,
    };
  });

/** The whole-Bible line of a finished book's card (ISC-109); without the strip it says the verses alone. */
export function standingText({ typed, total, books }: ShareStanding): string {
  if (books == null) return challengeCopy.standing(typed, total);
  const done = [...books].filter((digit) => digit === "9").length;
  return `${challengeCopy.books(done, books.length)} · ${challengeCopy.verses(typed, total)}`;
}

type Point = readonly [x: number, y: number];

export type Polygon = readonly Point[];

type Box = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

export type StripShapes = {
  readonly outline: readonly Polygon[];
  readonly solid: readonly Polygon[];
  readonly hatch: readonly Polygon[];
  /** Around the card's own book. */
  readonly here: readonly Polygon[];
};

/** In pixels of the 1200 by 630 picture. */
const gap = 3;
const apart = 12;
const leastWidth = 4;
const leastFill = 9;
const stripe = 5;
const stripeStep = 9;

const cornersOf = ({ x, y, width, height }: Box, out = 0): Polygon => [
  [x - out, y - out],
  [x + width + out, y - out],
  [x + width + out, y + height + out],
  [x - out, y + height + out],
];

/** The part of a polygon where `side` is not negative. */
function cut(polygon: Polygon, side: (point: Point) => number): Polygon {
  return polygon.flatMap((a, i) => {
    const b = polygon[(i + 1) % polygon.length];
    const from = side(a);
    const to = side(b);
    const kept: Point[] = from >= 0 ? [a] : [];
    if (from >= 0 !== to >= 0) {
      const t = from / (from - to);
      kept.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
    return kept;
  });
}

/** Diagonal stripes, cut to the box. */
function hatched(box: Box): Polygon[] {
  const stripes: Polygon[] = [];
  const end = box.x + box.width + box.y + box.height;
  const start = Math.floor((box.x + box.y) / stripeStep) * stripeStep;
  for (let at = start; at < end; at += stripeStep) {
    const drawn = cut(
      cut(cornersOf(box), ([x, y]) => x + y - at),
      ([x, y]) => at + stripe - x - y,
    );
    if (drawn.length > 2) stripes.push(drawn);
  }
  return stripes;
}

/** The strip as polygons that fill a box of the share picture. */
export function stripShapes(
  books: readonly StripBook[],
  here: string,
  box: Box,
): StripShapes {
  const outline: Polygon[] = [];
  const solid: Polygon[] = [];
  const hatch: Polygon[] = [];
  const around: Polygon[] = [];
  const grown = books.reduce((sum, book) => sum + stripGrow(book), 0);
  const free =
    box.width - gap * (books.length - 1) - apart - leastWidth * books.length;
  let { x } = box;
  for (const book of books) {
    if (standsApart(book)) x += apart;
    const width = leastWidth + (free * stripGrow(book)) / grown;
    const segment = { ...box, x, width };
    outline.push(cornersOf(segment));
    if (book.mark === "done") {
      solid.push(cornersOf(segment));
    } else if (book.mark === "work") {
      const height = Math.max(leastFill, box.height * book.part);
      const y = box.y + box.height - height;
      hatch.push(...hatched({ x, y, width, height }));
    }
    if (book.id === here) around.push(cornersOf(segment, 4));
    x += width + gap;
  }
  return { outline, solid, hatch, here: around };
}

/** Where the strip stands in the picture. */
export const stripBox: Box = { x: 64, y: 362, width: 1072, height: 56 };

/** Where the picture's title and whole-Bible line stand: with the strip, higher and smaller, to give it room. */
export const cardLayout = (strip: boolean) =>
  strip
    ? { titleTop: 135, titleSize: 156, lineY: 340 }
    : { titleTop: 205, titleSize: 180, lineY: 430 };

/** How long the card's title is, for the style sheet to fit it on one line. */
export const titleLetters = (title: string) =>
  ({ "--letters": title.length }) as Record<string, number>;
