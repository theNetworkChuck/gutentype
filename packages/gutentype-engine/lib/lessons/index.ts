import { type VerseLocation } from "../record.ts";
import { spotId, type WeakSpot } from "../spots/index.ts";

export * from "./occurrences.ts";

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

/** The pack builder keeps only dense matches. Draw four without replacement. */
export function lesson(
  index: VerseIndex,
  spot: WeakSpot,
  random: () => number = Math.random,
): EngineLesson | null {
  if (spot.closed) return null;
  const postings = index.bySpot[spotId(spot.spot)];
  if (!postings || postings.length < 4) return null;
  const pool = postings.slice();
  const draw = () => {
    const [[i, count]] = pool.splice(Math.floor(random() * pool.length), 1);
    return count > 0 ? index.verses[i] : null;
  };
  const [a, b, c, d] = [draw(), draw(), draw(), draw()];
  if (!a || !b || !c || !d) return null;
  const speed = Math.round(spot.now.speed / 5);
  const average = Math.round(spot.average.speed / 5);
  const missed = Math.round(spot.now.missRate * 100);
  return {
    pack: index.pack,
    spot,
    verses: [a, b, c, d],
    reason: `${spot.name} — you typed at ${speed} words a minute, compared with your usual ${average}. You missed ${missed}% of these keys.`,
  };
}
