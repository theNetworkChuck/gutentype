import { type VerseLocation } from "../record.ts";
import { type WeakSpot } from "../spots/index.ts";

export type IndexedVerse = Omit<VerseLocation, "pack"> & {
  readonly text: string;
};

/** Built per pack, after exclusions. Each posting points into verses by zero-based index. */
export type VerseIndex = {
  readonly pack: string;
  readonly verses: readonly IndexedVerse[];
  /** Keyed by spotId. */
  readonly bySpot: Readonly<
    Record<string, readonly (readonly [index: number, occurrences: number])[]>
  >;
};

export type EngineLesson = {
  readonly pack: string;
  readonly spot: WeakSpot;
  readonly reason: string;
  readonly verses: readonly [
    IndexedVerse,
    IndexedVerse,
    IndexedVerse,
    IndexedVerse,
  ];
};

/** Stub for 4b. Use only whole verses from the caller's index, with no fallback to another pack. */
export function lesson(
  index: VerseIndex,
  spot: WeakSpot,
  random: () => number = Math.random,
): EngineLesson | null {
  if (index.verses.length < 4) return null;
  const [a, b, c, d] = index.verses;
  const speed = Math.round(spot.now.speed / 5);
  const average = Math.round(spot.average.speed / 5);
  const missed = Math.round(spot.now.missRate * 100);
  return {
    pack: index.pack,
    spot,
    verses: [a, b, c, d],
    reason: `${spot.name} slows you to ${speed} words a minute from your usual ${average}. You missed ${missed}% of these keys.`,
  };
}
