import { type Typing, type VerseFacts } from "../history.ts";
import { type VerseLocation } from "../record.ts";
import { type Spot } from "../spots/catalogue.ts";
import { spotPlaces } from "../spots/index.ts";
import { holdsStop } from "../stop.ts";
import {
  type CostlyWord,
  type Phrase,
  phraseAround,
  type Span,
} from "../words.ts";
import { type DrillItem, type DrillNumbers, type VerseDrill } from "./index.ts";
import { mean, measure } from "./measure.ts";
import { type Safe } from "./safe.ts";

/** How many words or places a drill has at most. */
const mostItems = 5;
/** A spot's places come from the latest so many verses that have it: as many as a spot is judged on. */
const spotVerses = 32;

export const verseKey = ({ pack, book, chapter, verse }: VerseLocation) =>
  `${pack}/${book}/${chapter}/${verse}`;

/** The latest typing of each verse, oldest first: a verse typed again is as it went the last time. */
export function latestOfEach(typings: readonly Typing[]): readonly Typing[] {
  const latest = new Map<string, Typing>();
  for (const typing of typings) latest.set(verseKey(typing), typing);
  return typings.filter((typing) => latest.get(verseKey(typing)) === typing);
}

/** Lowercase with straight apostrophes, as a word spot's value is. */
export const fold = (text: string) => text.toLowerCase().replaceAll("’", "'");

/**
 * Where a word comes by itself in a text, or a spot with the same characters, in code points. What a thing was before
 * its drill and what it is in Read since are both measured at these places.
 */
export function placesOf(
  text: string,
  word: string,
  spot: Spot | null = null,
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

/** The verse as it was typed, or as the pack has it. Null where neither is known, or where they are not the same. */
export function realText(typing: Typing, facts: VerseFacts): string | null {
  const real = facts.textOf(typing);
  if (typing.record == null) return real;
  const typed = typing.record.keys.map(({ expected }) => expected).join("");
  return real == null || real === typed ? typed : null;
}

/** Whether the marked part can be timed in its phrase: nothing times the first key. */
const canBeTimed = ({ mark: [, end] }: Phrase) => end > 1;

/**
 * The dearest words that the lists let in, in the order given. `typings` are those the words were found in, one for each
 * verse. A costly word has all its places added up, and a drill says how it goes each time: so before it is a mean too.
 */
export function wordItems(
  costly: readonly CostlyWord[],
  typings: readonly Typing[],
  safe: Safe,
): readonly DrillItem[] {
  const items: DrillItem[] = [];
  for (const { pack, book, chapter, verse, word, ...found } of costly) {
    if (items.length === mostItems) break;
    const phrase = safe.phrase(found.phrase);
    if (phrase == null || !canBeTimed(phrase)) continue;
    const before = mean(typings.flatMap((typing) => timesOf(typing, word)));
    if (before == null) continue;
    items.push({ pack, book, chapter, verse, word, phrase, before });
  }
  return items;
}

/** How a word went each time it came up in a verse. */
function timesOf({ record }: Typing, word: string): readonly DrillNumbers[] {
  if (record == null) return [];
  const text = record.keys.map(({ expected }) => expected).join("");
  return placesOf(text, word)
    .map((place) => measure(record.keys, place))
    .filter((numbers) => numbers != null);
}

const slowestFirst = (a: DrillItem, b: DrillItem) =>
  a.before.speed - b.before.speed;

/**
 * The places of a spot that were typed slowest, the time to put a miss right included. Each is from another verse as
 * long as there are enough of them. `typings` are one for each verse, oldest first.
 */
export function spotItems(
  spot: Spot,
  typings: readonly Typing[],
  facts: VerseFacts,
  safe: Safe,
): readonly DrillItem[] {
  const phrases = new Set<string>();
  /** By their turn in their own verse: every verse's slowest place, then every verse's second. */
  const turns: DrillItem[][] = [];
  let verses = 0;
  for (let i = typings.length - 1; i >= 0 && verses < spotVerses; i--) {
    const { record, pack, book, chapter, verse } = typings[i];
    if (record == null) continue;
    const text = realText(typings[i], facts);
    if (text == null) continue;
    const places = spotPlaces(text, spot);
    if (places.length === 0) continue;
    verses++;
    const here: DrillItem[] = [];
    for (const place of places) {
      const before = measure(record.keys, place);
      const phrase = safe.phrase(phraseAround(text, place));
      if (before == null || phrase == null || !canBeTimed(phrase)) continue;
      const word = [...phrase.text].slice(...phrase.mark).join("");
      here.push({ pack, book, chapter, verse, word, phrase, before });
    }
    let turn = 0;
    for (const item of here.sort(slowestFirst)) {
      if (phrases.has(item.phrase.text)) continue; // The same words are typed once a round.
      phrases.add(item.phrase.text);
      (turns[turn++] ??= []).push(item);
    }
  }
  return turns.flatMap((items) => items.sort(slowestFirst)).slice(0, mostItems);
}

/** The verse with the most missed keys, or the slowest without a stop. Of two that are the same, the later one. */
export function verseDrill(
  kind: VerseDrill["kind"],
  typings: readonly Typing[],
  facts: VerseFacts,
  safe: Safe,
): VerseDrill | null {
  const usual =
    typings.reduce((sum, { speed }) => sum + speed, 0) / typings.length;
  // Without a record a stop cannot be seen, only that it is likely: under a third of the usual speed.
  const unbroken = ({ record, speed }: Typing) =>
    record != null ? !holdsStop(record.keys) : speed >= usual / 3;
  const chosen =
    kind === "clean"
      ? typings
          .filter(({ missed }) => missed != null && missed > 0)
          .sort((a, b) => b.missed! - a.missed! || b.index - a.index)
      : typings
          .filter((typing) => typing.speed > 0 && unbroken(typing))
          .sort((a, b) => a.speed - b.speed || b.index - a.index);
  for (const typing of chosen) {
    const text = realText(typing, facts);
    if (text == null || !safe.verse(text)) continue;
    const { pack, book, chapter, verse, speed, missed, finishedAt } = typing;
    const drill = {
      ...{ pack, book, chapter, verse, text, finishedAt },
      request: { kind },
      // The text is known, so the misses are.
      before: { speed, misses: missed ?? 0 },
    };
    return kind === "clean"
      ? { ...drill, kind, mostMisses: 1 }
      : // A tenth more, in whole words a minute. Multiplied first, so that 50 asks for 55 and not for 56.
        { ...drill, kind, leastSpeed: Math.ceil((speed * 11) / 50) * 5 };
  }
  return null;
}
