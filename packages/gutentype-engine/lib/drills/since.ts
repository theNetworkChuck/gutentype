import { type History } from "../history.ts";
import { type TypedVerse } from "../record.ts";
import { type Spot, spotId } from "../spots/catalogue.ts";
import { spotPlaces } from "../spots/index.ts";
import { type Span } from "../words.ts";
import { type DrillNumbers } from "./index.ts";
import { verseKey } from "./items.ts";
import { mean, measure } from "./measure.ts";
import { type DrillResult, type DrillResultItem } from "./store.ts";

/** Something that was drilled, and how it has gone in Read since (ISC-200). */
export type DrilledThing = {
  /** The latest drill it was in. */
  readonly result: DrillResult;
  readonly item: DrillResultItem;
  /** How often it was typed in Read after that drill. 0: it has not come up since. */
  readonly times: number;
  /** Over those typings: the speed, and misses each time. Null when there are none. */
  readonly since: DrillNumbers | null;
};

/**
 * Each thing once, the latest drilled first. Only keystroke records finished after the drill count, never typing in a
 * drill. A word is the same word anywhere in Read, and a verse drill's thing is its verse. A place of a spot is the same
 * wherever the spot comes with the same characters: every comma with the space after it is one thing.
 */
export function drilledSince(
  results: readonly DrillResult[],
  history: History,
): readonly DrilledThing[] {
  const things = new Map<string, DrilledThing>();
  const textOf = textsOnce();
  for (const result of [...results].sort((a, b) => b.at - a.at)) {
    const drilled = new Map<string, DrillResultItem[]>();
    for (const item of result.items) {
      if (item.drilled == null) continue; // Not reached, so not drilled.
      const key = thingOf(result, item);
      drilled.set(key, [...(drilled.get(key) ?? []), item]);
    }
    for (const [key, items] of drilled) {
      if (things.has(key)) continue;
      const typed = typedSince(result, items[0], history, textOf);
      things.set(key, {
        result,
        item: together(items),
        times: typed.length,
        since: mean(typed),
      });
    }
  }
  return [...things.values()];
}

/** Lowercase with straight apostrophes, as a word spot's value is. */
const fold = (text: string) => text.toLowerCase().replaceAll("’", "'");

/** The spot whose places were drilled. A word that was drilled as a spot is a word like any other. */
const spotOf = ({ request }: DrillResult): Spot | null =>
  request.kind === "spot" && request.spot.level !== "word"
    ? request.spot
    : null;

function thingOf(result: DrillResult, item: DrillResultItem): string {
  if (item.word == null) return `verse ${verseKey(item)}`;
  const spot = spotOf(result);
  return `${spot == null ? "word" : spotId(spot)} ${fold(item.word)}`;
}

/** The items of one drill that are the same thing, as one. It passed when all of them did. */
function together(items: readonly DrillResultItem[]): DrillResultItem {
  if (items.length === 1) return items[0];
  return {
    ...items[0],
    before: mean(items.map(({ before }) => before))!,
    drilled: mean(items.map(({ drilled }) => drilled!)),
    passed: items.every(({ passed }) => passed),
  };
}

/** How it went each time it came up in Read after the drill. */
function typedSince(
  result: DrillResult,
  item: DrillResultItem,
  { typings }: History,
  textOf: (record: TypedVerse) => string,
): readonly DrillNumbers[] {
  const { word } = item;
  const spot = spotOf(result);
  const found: DrillNumbers[] = [];
  for (let i = typings.length - 1; i >= 0; i--) {
    const { record, finishedAt, speed, missed } = typings[i];
    if (finishedAt <= result.at) break; // Oldest first, so nothing before this one is later.
    if (record == null) continue;
    if (word == null) {
      if (verseKey(record) === verseKey(item))
        found.push({ speed, misses: missed ?? 0 });
      continue;
    }
    for (const place of placesOf(textOf(record), word, spot)) {
      // Null for the one key that begins a verse, which has no time.
      const numbers = measure(record.keys, place);
      if (numbers != null) found.push(numbers);
    }
  }
  return found;
}

/** Every drilled thing asks for the same texts. */
function textsOnce() {
  const texts = new Map<TypedVerse, string>();
  return (record: TypedVerse): string => {
    let text = texts.get(record);
    if (text == null) {
      text = record.keys.map(({ expected }) => expected).join("");
      texts.set(record, text);
    }
    return text;
  };
}

/** Where the thing comes in a verse, in code points. */
function placesOf(
  text: string,
  word: string,
  spot: Spot | null,
): readonly Span[] {
  const wanted = fold(word);
  const folded = fold(text);
  if (!folded.includes(wanted)) return []; // Most verses, and it costs little to know.
  if (spot != null) {
    const chars = [...text];
    return spotPlaces(text, spot).filter(
      (place) => fold(chars.slice(...place).join("")) === wanted,
    );
  }
  const places: Span[] = [];
  let at = folded.indexOf(wanted);
  for (; at >= 0; at = folded.indexOf(wanted, at + wanted.length)) {
    const before = folded.slice(0, at);
    // By itself, and not as a part of another word: "king" is not in "king's" or "kingdom".
    if (/\p{L}'?$/u.test(before)) continue;
    if (/^'?\p{L}/u.test(folded.slice(at + wanted.length))) continue;
    const start = [...before].length;
    places.push([start, start + [...wanted].length]);
  }
  return places;
}
