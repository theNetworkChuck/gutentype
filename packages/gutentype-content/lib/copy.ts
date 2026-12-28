import { type Pack } from "./pack.ts";

/*
 * Interface copy shared by the server shell and the browser pages, so the first paint and the hydrated page say
 * the same thing. Product copy, never devotional (ISC-46): the Bible is named, never sold.
 */
export const siteName = "Gutentype";

/** The site in one line: the social card's text on every page that has none of its own (ISC-98). */
export const tagline = "Type the whole Bible, any book in any order.";

/** The label on every page (ISC-66). */
export const translationLabel = (pack: Pack) =>
  `${pack.info.label} (${pack.info.short})`;

/** The front page's description and its social card's text (ISC-98). `verses` is the pack's total, ready to read. */
export const challengeLine = (pack: Pack, verses: string) =>
  `Type the whole Bible: ${verses} verses in the ${translationLabel(pack)}, any book in any order.`;

/** The line at the top of Learn (ISC-30). */
export const learnLine = (pack: Pack) =>
  `Learn to touch-type. Every word you type is from the Bible. You are typing the ${translationLabel(pack)}.`;
