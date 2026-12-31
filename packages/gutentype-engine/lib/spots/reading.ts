import { type Keystroke, type TypedVerse } from "../record.ts";
import { isStop } from "../stop.ts";
import { type Spot, spotId } from "./catalogue.ts";

/** Some keys of one typing. A stop, and the first key of a verse, count for their misses and not for their time. */
export type Sum = {
  keys: number;
  misses: number;
  /** The keys that have a time, and their time, with whatever it took to put a miss right. */
  timed: number;
  ms: number;
};

export const sum = (): Sum => ({ keys: 0, misses: 0, timed: 0, ms: 0 });

export function include(to: Sum, { ms, wrong }: Keystroke, index: number) {
  to.keys++;
  if (wrong !== undefined) to.misses++;
  if (index > 0 && !isStop(ms)) {
    to.timed++;
    to.ms += ms;
  }
}

/**
 * Keys that cost a person the same by their nature, and so may be compared: a capital needs Shift, and so do some
 * marks. A name with a space is a pool, everything of that kind in the verse. A name that starts with "^" means
 * something to one spot only.
 */
export type Bucket = string;

export type Group = {
  readonly spot: Spot;
  readonly parts: Map<Bucket, Sum>;
  readonly positions: number[];
  /** The bucket of each position. */
  readonly buckets: Bucket[];
  places: number;
};

export type Reading = {
  readonly finishedAt: number;
  readonly keys: readonly Keystroke[];
  /** Milliseconds a key over the verse, which says nothing about a spot. A verse of many names is no slower for it. */
  readonly pace: number;
  readonly groups: ReadonlyMap<string, Group>;
  readonly pools: ReadonlyMap<Bucket, Sum>;
  /** The spots that each key belongs to. */
  readonly labels: readonly (readonly string[])[];
};

/** A test of one character, asked once for each: a history has the same few in every verse. */
function once(pattern: RegExp): (char?: string) => boolean {
  const known = new Map<string, boolean>();
  return (char) => {
    if (char == null) return false;
    let is = known.get(char);
    if (is === undefined) known.set(char, (is = pattern.test(char)));
    return is;
  };
}

const isLetter = once(/\p{L}/u);
const isUpper = once(/\p{Lu}/u);
const isMark = once(/\p{P}/u);
const isSpace = once(/\s/u);
const isApostrophe = once(/['’]/u);
const isQuote = once(/["'“”‘’]/u);
/** Marks typed with Shift. */
const isShifted = once(/[!?:"“”()…]/u);

export type Word = {
  /** In code points, the end not included. */
  readonly start: number;
  readonly end: number;
  /** As the verse writes it. */
  readonly text: string;
};

/** The words of a typing, without the punctuation around them. */
export function wordsIn(keys: readonly Keystroke[]): Word[] {
  const words: Word[] = [];
  const char = (i: number) => keys[i]?.expected;
  for (let i = 0; i < keys.length; i++) {
    if (!isLetter(char(i))) continue;
    const start = i;
    let text = "";
    while (
      isLetter(char(i)) ||
      (isApostrophe(char(i)) && isLetter(char(i + 1)))
    ) {
      text += char(i++);
    }
    words.push({ start, end: i, text });
  }
  return words;
}

/** Lower case, with one kind of apostrophe: the value of a word's spot. */
export const wordValue = (text: string): string =>
  text.toLowerCase().replaceAll("’", "'");

/**
 * Words of one length, and with the same letters that need Shift, may be compared. The first key of a verse has no
 * time, so the word there is one without Shift.
 */
export function wordKind({ start, text }: Word): {
  readonly letters: number;
  readonly shift: string;
} {
  const letters = [...text].filter(isLetter);
  return {
    letters: letters.length,
    shift: letters
      .map((char, i) => (isUpper(char) && start + i > 0 ? "A" : "a"))
      .join(""),
  };
}

/** One pass over code points. The positions are kept, so that spots that share keys can be told apart. */
export function reading({ keys, finishedAt }: TypedVerse): Reading {
  const groups = new Map<string, Group>();
  const pools = new Map<Bucket, Sum>();
  const labels = keys.map((): string[] => []);
  const plain = sum();
  const part = (parts: Map<Bucket, Sum>, bucket: Bucket) => {
    let found = parts.get(bucket);
    if (!found) parts.set(bucket, (found = sum()));
    return found;
  };
  function add(spot: Spot, bucket: Bucket, start: number, end = start + 1) {
    const id = spotId(spot);
    let group = groups.get(id);
    if (!group) {
      group = {
        spot,
        parts: new Map(),
        positions: [],
        buckets: [],
        places: 0,
      };
      groups.set(id, group);
    }
    // A whole word is one place, and all its keys count.
    group.places++;
    const counted = part(group.parts, bucket);
    for (let i = start; i < end; i++) {
      group.positions.push(i);
      group.buckets.push(bucket);
      labels[i].push(id);
      include(counted, keys[i], i);
    }
  }
  function pool(bucket: Bucket, start: number, end = start + 1) {
    const counted = part(pools, bucket);
    for (let i = start; i < end; i++) include(counted, keys[i], i);
  }

  const starts = new Set<number>();
  for (const word of wordsIn(keys)) {
    const { start, end, text } = word;
    const { letters, shift } = wordKind(word);
    const bucket = `word ${letters} ${shift}`;
    starts.add(start);
    pool(bucket, start, end);
    add({ level: "word", value: wordValue(text) }, bucket, start, end);
  }
  const char = (i: number) => keys[i]?.expected;
  let afterPeriod = false;
  for (const [i, key] of keys.entries()) {
    const ch = key.expected;
    const letter = isLetter(ch);
    const upper = isUpper(ch);
    const mark = isMark(ch);
    if (!upper && !mark) include(plain, key, i);
    // In a run of capitals Shift stays down.
    const capital = isUpper(char(i - 1)) ? "capital run" : "capital one";
    if (letter) {
      const small = starts.has(i) ? "letter first" : "letter inside";
      const bucket = upper ? capital : small;
      pool(bucket, i);
      add({ level: "letter", value: ch.toLowerCase() }, bucket, i);
    }
    if (starts.has(i))
      add({ level: "pattern", value: "word-start" }, `^${upper}`, i);
    if (upper) {
      add({ level: "symbol", value: "capitals" }, `^${capital}`, i);
      add({ level: "symbol", value: ch }, capital, i);
      if (afterPeriod) add({ level: "pattern", value: "after-period" }, "^", i);
    }
    if (mark) {
      const bucket = isShifted(ch) ? "mark shift" : "mark plain";
      pool(bucket, i);
      add({ level: "symbol", value: "punctuation" }, `^${ch}`, i);
      add({ level: "symbol", value: ch }, bucket, i);
    }
    if (char(i - 1) === ",")
      add({ level: "pattern", value: "after-comma" }, `^${ch === " "}`, i);
    const quote = isQuote(ch);
    const apostrophe =
      isApostrophe(ch) && isLetter(char(i - 1)) && isLetter(char(i + 1));
    if (quote && !apostrophe)
      add({ level: "pattern", value: "quote-marks" }, `^${ch}`, i);
    if (!quote && !isSpace(ch)) afterPeriod = ch === ".";
    if (keys.length >= 120 && i >= Math.floor((keys.length * 2) / 3))
      add({ level: "pattern", value: "last-third" }, "^", i);
  }
  return {
    finishedAt,
    keys,
    pace: plain.timed > 0 ? plain.ms / plain.timed : 0,
    groups,
    pools,
    labels,
  };
}
