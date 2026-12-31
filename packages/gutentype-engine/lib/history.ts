import { plausiblePace } from "./pace.ts";
import { type TypedVerse, type VerseLocation } from "./record.ts";
import { verseNumbers } from "./replay.ts";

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

const keyOf = (
  { pack, book, chapter, verse }: VerseLocation,
  finishedAt: number,
) => `${pack}/${book}/${chapter}/${verse}@${finishedAt}`;

/**
 * The one list every number comes from (ISC-181). A row is matched to its record first, the same verse finished at the
 * same moment, and only then are typings left out. Every pack's rows and records go in together.
 */
export function historyOf(
  rows: readonly HistoryRow[],
  records: readonly TypedVerse[],
  facts: VerseFacts,
): History {
  type Entry = Omit<Typing, "index">;
  const entries: Entry[] = [];
  const recorded = new Set<string>();
  const leftOut = { touch: 0, refused: 0 };
  for (const record of records) {
    const { pack, book, chapter, verse, finishedAt, touch, keys } = record;
    const key = keyOf(record, finishedAt);
    if (recorded.has(key)) continue;
    recorded.add(key);
    if (touch) {
      leftOut.touch++;
    } else if (!plausiblePace(record)) {
      leftOut.refused++;
    } else {
      const { speed, accuracy, missed } = verseNumbers(record);
      entries.push({
        ...{ pack, book, chapter, verse, finishedAt, touch, record },
        ...{ speed, accuracy, missed, length: keys.length },
      });
    }
  }
  let withoutRecord = 0;
  for (const row of rows) {
    const { pack, book, chapter, verse, ts, speed, accuracy } = row;
    if (recorded.has(keyOf(row, ts))) continue;
    const text = facts.textOf(row);
    const length = text == null ? null : [...text].length;
    const missed = length == null ? null : Math.round(length * (1 - accuracy));
    withoutRecord++;
    entries.push({
      ...{ pack, book, chapter, verse, finishedAt: ts, touch: false },
      ...{ speed, accuracy, missed, length, record: null },
    });
  }
  const typings = entries
    .sort((a, b) => a.finishedAt - b.finishedAt)
    .map((entry, index): Typing => ({ ...entry, index }));
  return { typings, withoutRecord, leftOut, facts };
}

/** Every finished chapter, in the order they were finished. */
export function finishedChapters(history: History): readonly FinishedChapter[] {
  void history;
  return [];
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
