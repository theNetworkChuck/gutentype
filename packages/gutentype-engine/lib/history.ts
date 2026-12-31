import { chapterFrom, chapterKey } from "./chapters.ts";
import { plausiblePace } from "./pace.ts";
import { type TypedVerse, type VerseLocation } from "./record.ts";
import { type VerseNumbers, verseNumbers } from "./replay.ts";

/** A finished verse as Read keeps it, one for each verse of a pack. The engine cannot import Read's own type. */
export type HistoryRow = VerseLocation & {
  /** Characters a minute. */
  readonly speed: number;
  /** 0..1 */
  readonly accuracy: number;
  /** Unix milliseconds. The keystroke record of the same typing has it as `finishedAt`. */
  readonly ts: number;
};

export type ChapterLocation = Omit<VerseLocation, "verse">;

/** What the engine has to be told about the Bible, because it cannot import the text. */
export type VerseFacts = {
  /** The verses of a chapter that can be typed, without those the translation leaves out. 0: no such chapter. */
  versesIn(chapter: ChapterLocation): number;
  /** The pack's text. Null while it is not loaded, or where there is none. */
  textOf(verse: VerseLocation): string | null;
};

/**
 * One finished typing of a verse in Read. It holds no `keys` of its own, so `score` takes it as numbers already worked
 * out. Speeds are characters a minute everywhere in the engine: a page divides by 5.
 */
export type Typing = VerseLocation & {
  /** Its place in `History.typings`, from 0. */
  readonly index: number;
  readonly finishedAt: number;
  /** A typing known to be from a touch screen is not in the history at all. */
  readonly touch: false;
  readonly speed: number;
  /** 0..1 */
  readonly accuracy: number;
  /** Characters in the verse. Null only without a record while the pack's text is not known. */
  readonly length: number | null;
  /** Missed keys, a whole number. Null as `length` is. */
  readonly missed: number | null;
  /** Its keystrokes. Null: a verse row only, which cannot say how it was typed and counts as typed on a keyboard. */
  readonly record: TypedVerse | null;
};

/** Every finished typing this browser or the account knows of, once each (ISC-181). */
export type History = {
  /** Oldest first. */
  readonly typings: readonly Typing[];
  /** How many of them have no keystroke record; the pages say so. */
  readonly withoutRecord: number;
  /** Typings with a record that count for nothing, and whose rows do not come back. */
  readonly leftOut: { readonly touch: number; readonly refused: number };
  readonly facts: VerseFacts;
};

/** What the hook that reads both stores gives a page. */
export type HistoryView = {
  readonly history: History;
  /** The verse rows of every pack as Read keeps them: `weekGoal` is worked out from these alone. */
  readonly rows: readonly HistoryRow[];
  /** Whose typing it is: an account, or null for the signed-out browser. The owner for `keptStore` and `drillStore`. */
  readonly owner: string | null;
  /** Show no number yet. */
  readonly pending: boolean;
  /** Everything has answered, the account included. Until then nothing is worked out that is kept, such as the goal. */
  readonly complete: boolean;
  /** The account's verses could not be read: what is shown is what this browser holds. */
  readonly failed: boolean;
};

/**
 * A chapter a person has finished: the moment the history first holds every one of its verses, in one translation. A
 * verse typed again later changes nothing about it.
 */
export type FinishedChapter = ChapterLocation & {
  /** One typing for each verse, in verse order: the latest there was at that moment. */
  readonly typings: readonly Typing[];
  /** When its last missing verse was typed. */
  readonly finishedAt: number;
  /** `Typing.index` of that verse. */
  readonly end: number;
  /** Means over the verses, each with equal weight, as everywhere. */
  readonly speed: number;
  readonly accuracy: number;
  /** In total. Null where one of the verses does not know. */
  readonly missed: number | null;
};

/**
 * Whether a verse finished at a moment is the first of its kind to be asked about. By the moment first, which almost
 * always tells two of them apart: a name made for each of the whole Bible's verses would take longer than all the rest.
 */
function newVerses(): (verse: VerseLocation, finishedAt: number) => boolean {
  const first = new Map<number, VerseLocation>();
  const others = new Map<number, VerseLocation[]>();
  return (verse, finishedAt) => {
    const there = first.get(finishedAt);
    if (there == null) {
      first.set(finishedAt, verse);
      return true;
    }
    const more = others.get(finishedAt) ?? [];
    if ([there, ...more].some((other) => isSame(other, verse))) return false;
    others.set(finishedAt, [...more, verse]);
    return true;
  };
}

const isSame = (a: VerseLocation, b: VerseLocation): boolean =>
  a.verse === b.verse &&
  a.chapter === b.chapter &&
  a.book === b.book &&
  a.pack === b.pack;

/** Worked out once for each record, for as long as the page is open. Null: faster than a person can type. */
const remembered = new WeakMap<
  TypedVerse,
  (VerseNumbers & { readonly length: number }) | null
>();

function numbersOf(record: TypedVerse) {
  let numbers = remembered.get(record);
  if (numbers === undefined) {
    numbers = plausiblePace(record)
      ? { ...verseNumbers(record), length: record.keys.length }
      : null;
    remembered.set(record, numbers);
  }
  return numbers;
}

/**
 * The one list every number comes from (ISC-181). A row is matched to its record first, the same verse finished at the
 * same moment, and only then are typings left out. Every pack's rows and records go in together.
 */
export function historyOf(
  rows: readonly HistoryRow[],
  records: readonly TypedVerse[],
  facts: VerseFacts,
): History {
  const typings: (Typing & { index: number })[] = [];
  const isNew = newVerses();
  const leftOut = { touch: 0, refused: 0 };
  for (const record of records) {
    const { pack, book, chapter, verse, finishedAt, touch } = record;
    if (!isNew(record, finishedAt)) continue;
    if (touch) {
      leftOut.touch++;
      continue;
    }
    const numbers = numbersOf(record);
    if (numbers == null) {
      leftOut.refused++;
      continue;
    }
    const { speed, accuracy, missed, length } = numbers;
    typings.push({
      index: 0,
      pack,
      book,
      chapter,
      verse,
      finishedAt,
      touch,
      speed,
      accuracy,
      length,
      missed,
      record,
    });
  }
  let withoutRecord = 0;
  for (const row of rows) {
    const { pack, book, chapter, verse, ts, speed, accuracy } = row;
    if (!isNew(row, ts)) continue;
    const text = facts.textOf(row);
    const length = text == null ? null : [...text].length;
    const missed = length == null ? null : Math.round(length * (1 - accuracy));
    withoutRecord++;
    typings.push({
      index: 0,
      pack,
      book,
      chapter,
      verse,
      finishedAt: ts,
      touch: false,
      speed,
      accuracy,
      length,
      missed,
      record: null,
    });
  }
  typings.sort((a, b) => a.finishedAt - b.finishedAt);
  for (const [index, typing] of typings.entries()) typing.index = index;
  return { typings, withoutRecord, leftOut, facts };
}

const finished = new WeakMap<History, readonly FinishedChapter[]>();

/** Every finished chapter, in the order they were finished. */
export function finishedChapters(history: History): readonly FinishedChapter[] {
  let chapters = finished.get(history);
  if (chapters == null) {
    chapters = findFinished(history);
    finished.set(history, chapters);
  }
  return chapters;
}

function findFinished({ typings, facts }: History): FinishedChapter[] {
  const found: FinishedChapter[] = [];
  const done = new Set<string>();
  // The latest typing of each verse so far, for the chapters still open.
  const open = new Map<string, Map<number, Typing>>();
  for (const typing of typings) {
    const key = chapterKey(typing);
    if (done.has(key)) continue;
    const latest = open.get(key) ?? new Map<number, Typing>();
    open.set(key, latest);
    latest.set(typing.verse, typing);
    if (latest.size === facts.versesIn(typing)) {
      found.push(chapterFrom(latest));
      done.add(key);
      open.delete(key);
    }
  }
  return found;
}

/** Every typing of a chapter's verses, finished or not, oldest first. */
export const typingsIn = (
  { typings }: History,
  { pack, book, chapter }: ChapterLocation,
): readonly Typing[] =>
  typings.filter(
    (typing) =>
      typing.pack === pack &&
      typing.book === book &&
      typing.chapter === chapter,
  );
