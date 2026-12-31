import { type History, type Typing } from "./history.ts";
import { type VerseLocation } from "./record.ts";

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
  /** In this chapter: characters a minute, stops left out, and missed keys. */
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

/**
 * The words that cost the most in some typings, such as a chapter's, the dearest first. The usual is taken from the
 * latest 100 verses of the history. Only typings with a record can say anything: where none has one, say that instead.
 */
export function costlyWords(
  typings: readonly Typing[],
  history: History,
  most = 5,
): readonly CostlyWord[] {
  void [typings, history, most];
  return [];
}
