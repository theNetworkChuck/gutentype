import { type Span } from "../words.ts";
import { type Spot } from "./catalogue.ts";

/** Where a match starts and ends in the text, as `slice` takes them. */
export type TextRange = readonly [start: number, end: number];

const word = /\p{L}+(?:['’]\p{L}+)*/gu;
const patterns = {
  "after-comma": /,(?=.)/gu,
  "after-period": /\.[\s"'“”‘’]*\p{Lu}/gu,
  "quote-marks": /["“”‘]|(?<!\p{L})['’]|['’](?!\p{L})/gu,
} as const;

/** From how many keys on a verse is a long one, whose last third is a spot. */
const longVerse = 120;

/**
 * Every place a spot comes in a text, in order and never overlapping, by the same rules as `reading`.
 * The last third of a long verse is one place, however many keys it has.
 */
export function occurrences(
  text: string,
  { level, value }: Spot,
): readonly TextRange[] {
  switch (level) {
    case "letter":
      return literal(text.toLowerCase(), value);
    case "word": {
      // Most verses do not have the word at all, and a search is much cheaper than taking the words apart.
      const lower = text.toLowerCase().replaceAll("’", "'");
      return lower.includes(value)
        ? matches(lower, word).filter(
            ([start, end]) => lower.slice(start, end) === value,
          )
        : [];
    }
    case "symbol":
      return value === "capitals"
        ? matches(text, /\p{Lu}/gu)
        : value === "punctuation"
          ? matches(text, /\p{P}/gu)
          : literal(text, value);
    case "pattern":
      switch (value) {
        case "word-start":
          return matches(text, word).map(([start]) => [start, start + 1]);
        case "after-comma":
          // The comma as well: the key after it is mostly a space, which cannot be seen by itself.
          return matches(text, patterns[value]).map(([start, end]) => [
            start,
            end + 1,
          ]);
        case "after-period":
          return matches(text, patterns[value]).map(([, end]) => [
            end - 1,
            end,
          ]);
        case "quote-marks":
          return matches(text, patterns[value]);
        case "last-third": {
          const { length } = text;
          return length >= longVerse
            ? [[Math.floor((length * 2) / 3), length]]
            : [];
        }
      }
  }
}

/**
 * Every place a spot comes in a verse, in order, in code points. The spots count these same places, and a drill takes
 * its phrases from them.
 */
export function spotPlaces(verse: string, spot: Spot): readonly Span[] {
  const points = (units: number) => [...verse.slice(0, units)].length;
  return occurrences(verse, spot).map(([start, end]) => [
    points(start),
    points(end),
  ]);
}

function matches(text: string, pattern: RegExp): TextRange[] {
  return Array.from(text.matchAll(pattern), ({ 0: found, index }) => [
    index,
    index + found.length,
  ]);
}

function literal(text: string, value: string): TextRange[] {
  const places: TextRange[] = [];
  for (
    let at = text.indexOf(value);
    at >= 0;
    at = text.indexOf(value, at + value.length)
  ) {
    places.push([at, at + value.length]);
  }
  return places;
}
