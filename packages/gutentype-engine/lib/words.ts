import { type History, type Typing } from "./history.ts";
import { type Keystroke, type VerseLocation } from "./record.ts";
import { type Word, wordKind, wordsIn, wordValue } from "./spots/reading.ts";
import { isStop } from "./stop.ts";

/** Where something starts and ends, in code points, the end not included. */
export type Span = readonly [start: number, end: number];

/** A word or a place inside its own words. */
export type Phrase = {
  /** A run of whole words of one verse, exactly as the verse has it. */
  readonly text: string;
  /** Where `text` begins in the verse, in code points. */
  readonly start: number;
  /** The marked part, in code points of `text`. */
  readonly mark: Span;
};

/** How many words a phrase has on either side of its marked part, at most. */
export const phraseWords = 3;

/** The words that cost the most lost at least this much, in milliseconds. */
export const costlyMs = 300;

export type CostlyWord = VerseLocation & {
  /** As the verse writes it, without the punctuation around it. */
  readonly word: string;
  readonly phrase: Phrase;
  /** In this chapter, all its places together: characters a minute, stops left out, and missed keys. */
  readonly speed: number;
  readonly misses: number;
  /** Milliseconds over the person's own typing of words that long, with the time its misses took to put right. */
  readonly lost: number;
};

/**
 * The marked part of a verse with up to three words on either side. The words it touches are whole, and it never leaves
 * the verse. The punctuation that hangs on a word belongs to it.
 */
export function phraseAround(verse: string, [from, to]: Span): Phrase {
  const chars = [...verse];
  if (!(from >= 0 && from < to && to <= chars.length))
    throw new RangeError("Expected a part of the verse");
  const space = (i: number) => /\s/u.test(chars[i]);
  let start = from;
  // A mark that begins or ends with the space between two words does not touch the word beyond it.
  while (start > 0 && !space(from) && !space(start - 1)) start--;
  for (let n = 0; n < phraseWords; n++) {
    let i = start;
    while (i > 0 && space(i - 1)) i--;
    if (i === 0) break;
    while (i > 0 && !space(i - 1)) i--;
    start = i;
  }
  let end = to;
  while (end < chars.length && !space(to - 1) && !space(end)) end++;
  for (let n = 0; n < phraseWords; n++) {
    let i = end;
    while (i < chars.length && space(i)) i++;
    if (i === chars.length) break;
    while (i < chars.length && !space(i)) i++;
    end = i;
  }
  return {
    text: chars.slice(start, end).join(""),
    start,
    mark: [from - start, to - start],
  };
}

/** How many of the latest verses say what is usual for a person. */
const usualVerses = 100;
/** So many typings of other words, at least, before a word is compared with them. */
const leastWords = 8;

/** What the typings of one word, or of many, add up to. Stops and the first key of a verse have no time. */
type Typed = {
  times: number;
  timed: number;
  ms: number;
  misses: number;
  /** The keys that were not missed. */
  clean: number;
  cleanMs: number;
};

function typed(keys: readonly Keystroke[], { start, end }: Word): Typed {
  const sum = { times: 1, timed: 0, ms: 0, misses: 0, clean: 0, cleanMs: 0 };
  for (let i = start; i < end; i++) {
    const { ms, wrong } = keys[i];
    if (wrong !== undefined) sum.misses++;
    if (i === 0 || isStop(ms)) continue;
    sum.timed++;
    sum.ms += ms;
    if (wrong !== undefined) continue;
    sum.clean++;
    sum.cleanMs += ms;
  }
  return sum;
}

/**
 * The time of a key in the person's other words of the same length, the ones that need Shift at the same letters where
 * there are enough of them. A length that hardly comes up is compared with the lengths next to it.
 */
function usualKey(history: History): (word: Word) => number | null {
  type Usual = Typed & { letters: number; shift: string; value: string };
  const words = new Map<string, Usual>();
  for (const { record } of history.typings.slice(-usualVerses)) {
    if (!record) continue;
    for (const word of wordsIn(record.keys)) {
      const kind = wordKind(word);
      const value = wordValue(word.text);
      const key = `${kind.shift} ${value}`;
      const now = typed(record.keys, word);
      const sum = words.get(key);
      if (!sum) {
        words.set(key, { ...now, ...kind, value });
      } else {
        sum.times += now.times;
        sum.clean += now.clean;
        sum.cleanMs += now.cleanMs;
      }
    }
  }
  const mean = (isSame: (word: Usual) => boolean): number | null => {
    let times = 0;
    let clean = 0;
    let ms = 0;
    for (const word of words.values()) {
      if (!isSame(word)) continue;
      times += word.times;
      clean += word.clean;
      ms += word.cleanMs;
    }
    return times >= leastWords && clean > 0 ? ms / clean : null;
  };
  let longest = 0;
  for (const { letters } of words.values())
    longest = Math.max(longest, letters);
  return (word) => {
    const { letters, shift } = wordKind(word);
    const value = wordValue(word.text);
    const same = mean((word) => word.shift === shift && word.value !== value);
    if (same != null) return same;
    for (let apart = 0; apart <= Math.max(longest, letters); apart++) {
      const near = mean(
        (word) =>
          Math.abs(word.letters - letters) <= apart && word.value !== value,
      );
      if (near != null) return near;
    }
    return null;
  };
}

/**
 * The words that cost the most in some typings, such as a chapter's, the dearest first. The usual is taken from the
 * latest 100 verses of the history. Only typings with a record can say anything: where none has one, say that instead.
 *
 * A word that comes more than once is one item, with all its places together, shown at the one that lost the most. Of a
 * verse typed more than once the latest typing counts.
 */
export function costlyWords(
  typings: readonly Typing[],
  history: History,
  most = 5,
): readonly CostlyWord[] {
  type Place = { typing: Typing; word: Word; lost: number };
  const latest = new Map<string, Typing>();
  for (const typing of typings) {
    const { pack, book, chapter, verse, finishedAt } = typing;
    const key = `${pack}/${book}/${chapter}/${verse}`;
    if (!typing.record) continue;
    if ((latest.get(key)?.finishedAt ?? -1) < finishedAt)
      latest.set(key, typing);
  }
  const usual = usualKey(history);
  const words = new Map<
    string,
    { timed: number; ms: number; misses: number; lost: number; worst: Place }
  >();
  for (const typing of latest.values()) {
    const { keys } = typing.record!;
    for (const word of wordsIn(keys)) {
      const expected = usual(word);
      if (expected == null) continue;
      const { timed, ms, misses } = typed(keys, word);
      const lost = ms - timed * expected;
      const place = { typing, word, lost };
      const value = wordValue(word.text);
      const sum = words.get(value);
      if (!sum) {
        words.set(value, { timed, ms, misses, lost, worst: place });
        continue;
      }
      sum.timed += timed;
      sum.ms += ms;
      sum.misses += misses;
      sum.lost += lost;
      if (lost > sum.worst.lost) sum.worst = place;
    }
  }
  return [...words.values()]
    .filter(({ lost }) => lost >= costlyMs)
    .sort((a, b) => b.lost - a.lost)
    .slice(0, most)
    .map(({ timed, ms, misses, lost, worst: { typing, word } }) => {
      const { pack, book, chapter, verse, record } = typing;
      const text = record!.keys.map(({ expected }) => expected).join("");
      return {
        ...{ pack, book, chapter, verse },
        word: word.text,
        phrase: phraseAround(text, [word.start, word.end]),
        speed: (60_000 * timed) / ms,
        misses,
        lost,
      };
    });
}
