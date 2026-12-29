import { type Spot } from "../spots/index.ts";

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
 * Every place a spot comes in a text, in order and never overlapping, by the rules the verse index was counted with.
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

/** How often a text practices the spot: once at every place, and with every key of a long verse's last third. */
export function countOccurrences(text: string, spot: Spot): number {
  const places = occurrences(text, spot);
  return spot.value === "last-third"
    ? places.reduce((sum, [start, end]) => sum + end - start, 0)
    : places.length;
}

/**
 * How many times as often, key for key, the spot comes in these verses as in the rest of the pack. Null where the rest
 * does not have it, or the verses do not.
 */
export function timesAsOften(
  verses: readonly { readonly text: string }[],
  spot: Spot,
  pack: Iterable<string>,
): number | null {
  let here = 0;
  let hereKeys = 0;
  for (const { text } of verses) {
    here += countOccurrences(text, spot);
    hereKeys += text.length;
  }
  let rest = -here;
  let restKeys = -hereKeys;
  for (const text of pack) {
    rest += countOccurrences(text, spot);
    restKeys += text.length;
  }
  return here > 0 && rest > 0 && restKeys > 0
    ? here / hereKeys / (rest / restKeys)
    : null;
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
