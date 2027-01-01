import { Pack } from "@gutentype/content";
import { useEffect } from "react";
import { type TypedVerse, type VerseSource } from "./contract.ts";
import { localDate } from "./daily/dates.ts";
import { type DaysStore } from "./days/store.ts";

/** Different verses finished on the local day of `now`, a verse typed in two translations once (ISC-213). */
export function versesOn(
  rows: readonly TypedVerse[],
  now: Date = new Date(),
): number {
  const start = new Date(now).setHours(0, 0, 0, 0);
  const end = new Date(start).setHours(24, 0, 0, 0);
  const verses = new Set<string>();
  for (const { book, chapter, verse, ts } of rows) {
    if (ts >= start && ts < end) verses.add(`${book} ${chapter}:${verse}`);
  }
  return verses.size;
}

/**
 * Tells the days how many verses were finished today, now and after each one. The rows may be only some of them while
 * the account has not answered: that many were typed all the same.
 */
export function useVersesToday(
  source: VerseSource | null,
  store: DaysStore,
): void {
  useEffect(() => {
    if (source == null) return;
    const packs = [...Pack.ALL].map(({ id }) => id);
    const count = () => {
      const now = new Date();
      const rows = packs.flatMap((pack) => source.view(pack).rows);
      void store.setVerses({
        date: localDate(now),
        count: versesOn(rows, now),
      });
    };
    const stop = source.subscribe(count);
    for (const pack of packs) void source.load(pack);
    count();
    return stop;
  }, [source, store]);
}
