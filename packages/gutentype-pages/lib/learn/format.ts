import { Pack } from "@gutentype/content";
import { asShown } from "@gutentype/engine";

/*
 * How the coach's pages say a number, a day and a place, so that the same thing reads the same on each of them. The
 * engine measures speed in characters a minute and accuracy as a fraction; a page says words a minute and percent, each
 * to one decimal.
 */

/** 486.5 characters a minute is 97.3 words a minute. */
export const wpmOf = (charactersAMinute: number): number =>
  charactersAMinute / 5;

/** `97.3`, and `98.0`. Rounded as the engine rounds when it says whether a mark is met. */
export const oneDecimal = (value: number): string =>
  (Math.round(value * 10) / 10).toFixed(1);

/** `97.3`, from characters a minute. */
export const speedText = (charactersAMinute: number): string =>
  asShown("speed", charactersAMinute).toFixed(1);

/** `97.3%`, from a fraction. */
export const percentText = (fraction: number): string =>
  `${asShown("accuracy", fraction).toFixed(1)}%`;

/**
 * `2.7` missed keys in every 100, from the fraction of keys right: what `percentText` leaves of 100. Beside a word on
 * misses it is this and never a count a verse, which goes up with longer verses alone.
 */
export const missedText = (fraction: number): string =>
  oneDecimal(100 - asShown("accuracy", fraction));

/** `31,102`. */
export const countText = (count: number): string =>
  count.toLocaleString("en-US");

/** `1 verse`, `530 verses`, and `2 misses` with the word for many given. */
export const plural = (count: number, one: string, many = `${one}s`): string =>
  `${countText(count)} ${count === 1 ? one : many}`;

/** `4 seconds`, `1 second`, `2.3 seconds`: to one decimal, and none where it is 0. */
export function secondsText(ms: number): string {
  const seconds = Math.round(ms / 100) / 10;
  return `${seconds.toLocaleString("en-US")} ${seconds === 1 ? "second" : "seconds"}`;
}

/** Which way something went. `same` is also a change too small to be one. */
export type Direction = "up" | "down" | "same";

export const directionOf = (change: number): Direction =>
  change > 0 ? "up" : change < 0 ? "down" : "same";

/** `up 3`, `down 12`, `no change`, of a whole number such as the score. */
export const moveText = (change: number): string =>
  change === 0
    ? "no change"
    : `${directionOf(change)} ${countText(Math.abs(change))}`;

/** `Nov 3` in the browser's time, and `Nov 3, 2025` where that was not this year. */
export function dayText(at: number, today: number = Date.now()): string {
  const day = new Date(at);
  return day.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(day.getFullYear() !== new Date(today).getFullYear() && {
      year: "numeric",
    }),
  });
}

export type ChapterPlace = {
  readonly pack: string;
  readonly book: string;
  readonly chapter: number;
};
export type VersePlace = ChapterPlace & { readonly verse: number };

/** `Acts 13`. */
export const chapterText = ({ pack, book, chapter }: ChapterPlace): string =>
  `${Pack.ALL.get(pack).book(book)?.name ?? book} ${chapter}`;

/** `Acts 13:33`. */
export const verseText = (place: VersePlace): string =>
  `${chapterText(place)}:${place.verse}`;
