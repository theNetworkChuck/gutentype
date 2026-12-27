import {
  type BibleCount,
  type CountBible,
  type FindNextVerse,
  type NextVerse,
} from "./contract.ts";

/** The whole-Bible counter: one function feeds every page (ISC-99, ISC-100, ISC-108). */
export const countBible: CountBible = (): BibleCount => {
  throw new Error("countBible: not built yet");
};

/** Where Continue goes (ISC-102). */
export const findNextVerse: FindNextVerse = (): NextVerse | null => {
  throw new Error("findNextVerse: not built yet");
};
