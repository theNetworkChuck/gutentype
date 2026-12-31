import { type History, type Typing } from "../history.ts";
import { type TypedVerse } from "../record.ts";
import { type Spot, spotId } from "../spots/catalogue.ts";
import { namedErrors, type Way } from "../trend.ts";
import { type DrillNumbers } from "./index.ts";
import { fold, placesOf, verseKey } from "./items.ts";
import { mean, measure } from "./measure.ts";
import { type DrillResult, type DrillResultItem } from "./store.ts";

/** Something that was drilled, and how it has gone in Read since (ISC-200). */
export type DrilledThing = {
  /** The latest drill it was in. */
  readonly result: DrillResult;
  /** Its `before` is how the thing usually went in Read up to the drill, not the worst moment that got it drilled. */
  readonly item: DrillResultItem;
  /** How often it was typed in Read after that drill. 0: it has not come up since. */
  readonly times: number;
  /** Over those typings: the speed, and misses each time. Null when there are none. */
  readonly since: DrillNumbers | null;
  /** Since against before. Null: there is too little typing of it, before the drill or since, to say anything. */
  readonly change: DrilledChange | null;
};

/** "same" also where the difference is within the person's own swing. */
export type DrilledChange = {
  readonly speed: Way;
  /** "down" is fewer misses. */
  readonly misses: Way;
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
      // Not reached before the drill was left. Without numbers in a finished drill, it was typed and not timed.
      if (item.drilled == null && !item.passed && !result.finished) continue;
      const key = thingOf(result, item);
      drilled.set(key, [...(drilled.get(key) ?? []), item]);
    }
    for (const [key, items] of drilled) {
      if (things.has(key)) continue;
      const read = readerOf(result, items[0], textOf);
      const { before, fair } = usualOf(result, history, read);
      const since = readSince(result, history, read);
      const item = together(items);
      things.set(key, {
        result,
        item: { ...item, before: mean(before.flat()) ?? item.before },
        times: since.flat().length,
        since: mean(since.flat()),
        change: fair ? changeOf(before, since) : null,
      });
    }
  }
  return [...things.values()];
}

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
    drilled: mean(items.flatMap(({ drilled }) => drilled ?? [])),
    passed: items.every(({ passed }) => passed),
  };
}

/** How a thing went in one typing of a verse: one for each time it comes there. Empty where it does not. */
type Reading = readonly DrillNumbers[];
type Reader = (typing: Typing) => Reading;

function readerOf(
  result: DrillResult,
  item: DrillResultItem,
  textOf: (record: TypedVerse) => VerseText,
): Reader {
  const { word } = item;
  if (word == null) {
    const wanted = verseKey(item);
    return ({ record, speed, missed }) =>
      record != null && verseKey(record) === wanted
        ? [{ speed, misses: missed ?? 0 }]
        : [];
  }
  const spot = spotOf(result);
  const wanted = fold(word);
  return ({ record }) => {
    if (record == null) return [];
    const { text, folded } = textOf(record);
    if (!folded.includes(wanted)) return []; // Most verses.
    return (
      placesOf(text, word, spot)
        .map((place) => measure(record.keys, place))
        // Null for the one key that begins a verse, which has no time.
        .filter((numbers) => numbers != null)
    );
  };
}

/** "Before" rests on the latest so many verses that have the thing: as many as a spot is judged on. */
const versesBefore = 32;

/** So many verses with the thing, before the drill and since, or nothing is said of a change. */
const leastReadings = 8;

/**
 * How the thing usually went in Read up to the drill. The places that were drilled were chosen for being slow, and would
 * look faster since with nothing changed, so every place counts. The words of a chapter were chosen for how they went
 * all through it, so theirs is how they went in other chapters. Where those have too few of a word it is the chapter's
 * own number, and `fair` is false: a change from that would only say how the word was chosen.
 */
function usualOf(
  { at, request }: DrillResult,
  history: History,
  read: Reader,
): { readonly before: readonly Reading[]; readonly fair: boolean } {
  if (request.kind === "words") {
    const before = readBefore(
      at,
      history,
      read,
      ({ pack, book, chapter }) =>
        pack !== request.pack ||
        book !== request.book ||
        chapter !== request.chapter,
    );
    if (before.length >= leastReadings) return { before, fair: true };
  }
  return {
    before: readBefore(at, history, read),
    fair: request.kind !== "words",
  };
}

/** The latest verses typed up to then that have the thing. */
function readBefore(
  at: number,
  { typings }: History,
  read: Reader,
  counts: (typing: Typing) => boolean = () => true,
): readonly Reading[] {
  const found: Reading[] = [];
  for (let i = typings.length - 1; i >= 0 && found.length < versesBefore; i--) {
    if (typings[i].finishedAt > at || !counts(typings[i])) continue;
    const reading = read(typings[i]);
    if (reading.length > 0) found.push(reading);
  }
  return found;
}

/** Every verse typed in Read after the drill that has the thing. */
function readSince(
  { at }: DrillResult,
  { typings }: History,
  read: Reader,
): readonly Reading[] {
  const found: Reading[] = [];
  for (let i = typings.length - 1; i >= 0; i--) {
    if (typings[i].finishedAt <= at) break; // Oldest first, so nothing before this one is later.
    const reading = read(typings[i]);
    if (reading.length > 0) found.push(reading);
  }
  return found;
}

function changeOf(
  before: readonly Reading[],
  since: readonly Reading[],
): DrilledChange | null {
  if (Math.min(before.length, since.length) < leastReadings) return null;
  return {
    speed: wayOf(before, since, ({ speed }) => speed),
    misses: wayOf(before, since, ({ misses }) => misses),
  };
}

/**
 * Named beyond as many standard errors of the difference as the verdict is. They come from how much the person swings
 * from verse to verse: a word that comes three times in one slow verse was slow once. As for the verdict they are worked
 * out twice, from all the verses as if nothing had changed and from each side on its own, and the larger one holds.
 */
function wayOf(
  before: readonly Reading[],
  since: readonly Reading[],
  of: (numbers: DrillNumbers) => number,
): Way {
  const a = swingOf(before, of);
  const b = swingOf(since, of);
  const all = swingOf([...before, ...since], of);
  const together = all.square * (a.share + b.share);
  const own = a.square * a.share + b.square * b.share;
  const least = namedErrors * Math.sqrt(Math.max(together, own));
  const by = b.mean - a.mean;
  // Below this a difference is only how a computer adds up.
  if (Math.abs(by) <= least + 1e-9) return "same";
  return by > 0 ? "up" : "down";
}

/** The mean over every time the thing came, as the page shows it, and how far the verses are from it. */
function swingOf(
  readings: readonly Reading[],
  of: (numbers: DrillNumbers) => number,
) {
  const times = readings.flat().length;
  const sums = readings.map((reading) =>
    reading.reduce((sum, numbers) => sum + of(numbers), 0),
  );
  const mean = sums.reduce((a, b) => a + b, 0) / times;
  const squares = sums.reduce(
    (sum, one, i) => sum + (one - mean * readings[i].length) ** 2,
    0,
  );
  return {
    mean,
    /** What one verse adds to the sum over what the mean would, squared: the usual size of it. */
    square: squares / (readings.length - 1),
    /** How much of that is left in the mean's own error. */
    share: readings.length / times ** 2,
  };
}

type VerseText = { readonly text: string; readonly folded: string };

/** Every drilled thing asks for the same texts, and a rare word for all of them. */
function textsOnce() {
  const texts = new Map<TypedVerse, VerseText>();
  return (record: TypedVerse): VerseText => {
    let found = texts.get(record);
    if (found == null) {
      const text = record.keys.map(({ expected }) => expected).join("");
      found = { text, folded: fold(text) };
      texts.set(record, found);
    }
    return found;
  };
}
