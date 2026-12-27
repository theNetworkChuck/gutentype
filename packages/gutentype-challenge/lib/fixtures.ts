import { Pack } from "@gutentype/content";
import { type TypedVerse } from "./contract.ts";

/*
 * Two people for tests and captures; no page imports this file. The rows are whole Read rows, ready for its store.
 */

export type FixtureRow = TypedVerse & {
  /** Characters per minute. */
  readonly speed: number;
  /** 0..1 */
  readonly accuracy: number;
};

/** Nothing typed: 0 of 31,086 on BSB, Start at John 1:1. */
export const newPersonRows = (): FixtureRow[] => [];

const day = 86_400_000;
const firstDay = Date.UTC(2026, 10, 18, 13);

/** What was typed, in the order it was typed: a pack, a book, its first and last chapter, the last chapter's end. */
const typed: readonly (readonly [Pack, string, number, number, number?])[] = [
  [Pack.BSB, "john", 1, 21],
  [Pack.KJV, "ruth", 1, 4],
  [Pack.BSB, "psalms", 1, 17],
  [Pack.BSB, "jonah", 1, 4],
  [Pack.KJV, "philippians", 1, 1],
  [Pack.BSB, "philippians", 1, 4],
  [Pack.BSB, "mark", 1, 3],
  [Pack.BSB, "james", 1, 5],
  [Pack.BSB, "proverbs", 1, 1],
  [Pack.BSB, "genesis", 1, 13, 10],
];

/**
 * 40 days in. On BSB: 1,872 verses, five books finished (John, Ruth, Jonah, Philippians, James), four in progress
 * (Genesis, Psalms, Mark, Proverbs), Continue at Genesis 13:11. Ruth was typed in KJV, and Philippians 1 in both. On KJV
 * the same rows also make 1,872, but John is in progress: BSB leaves out John 5:4.
 */
export function fortyDaysRows(): FixtureRow[] {
  const refs = typed.flatMap(([pack, book, from, to, end]) => {
    const { chapters } = pack.book(book)!;
    const out: Omit<FixtureRow, "ts" | "speed" | "accuracy">[] = [];
    for (let chapter = from; chapter <= to; chapter++) {
      const last = chapter === to && end != null ? end : chapters[chapter - 1];
      for (let verse = 1; verse <= last; verse++) {
        if (!pack.isOmitted(book, chapter, verse)) {
          out.push({ pack: pack.id, book, chapter, verse });
        }
      }
    }
    return out;
  });
  return refs.map((ref, i) => ({
    ...ref,
    speed: 220 + (i % 9) * 10,
    accuracy: 0.94 + (i % 6) / 100,
    ts: firstDay + Math.floor((i / refs.length) * 40 * day),
  }));
}
