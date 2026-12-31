import { Pack } from "@gutentype/content";
import {
  type HistoryRow,
  replay,
  type TypedVerse,
  type VerseFacts,
  type VerseLocation,
} from "@gutentype/engine";

/** The real Bible, as the hook in Read tells the engine about it. No text is loaded. */
export const bible: VerseFacts = {
  versesIn({ pack: id, book, chapter }) {
    const pack = [...Pack.ALL].find((pack) => pack.id === id);
    const count = pack?.book(book)?.chapters[chapter - 1] ?? 0;
    let verses = 0;
    for (let verse = 1; verse <= count; verse++)
      if (!pack!.isOmitted(book, chapter, verse)) verses++;
    return verses;
  },
  textOf: () => null,
};

/** The row Read keeps of a typing. */
export function rowOf(record: TypedVerse): HistoryRow {
  const { pack, book, chapter, verse, finishedAt } = record;
  const { speed, accuracy } = replay(record);
  return { pack, book, chapter, verse, speed, accuracy, ts: finishedAt };
}

/** Read keeps one row for a verse, the latest. */
export function latestRows(rows: readonly HistoryRow[]): HistoryRow[] {
  const kept = new Map<string, HistoryRow>();
  for (const row of [...rows].sort((a, b) => a.ts - b.ts))
    kept.set([row.pack, row.book, row.chapter, row.verse].join("/"), row);
  return [...kept.values()];
}

/** A made-up row: words a minute and keys right in percent, as a page says them. */
export const madeRow = (
  verse: VerseLocation,
  ts: number,
  wpm: number,
  right: number,
): HistoryRow => ({ ...verse, ts, speed: wpm * 5, accuracy: right / 100 });

/** The verses of a chapter that can be typed. */
export const chapterOf = (book: string, chapter: number): VerseLocation[] =>
  Array.from(
    { length: Pack.BSB.book(book)!.chapters[chapter - 1] },
    (_, i) => ({ pack: Pack.BSB.id, book, chapter, verse: i + 1 }),
  ).filter(({ verse }) => !Pack.BSB.isOmitted(book, chapter, verse));
