import { type TypedVerse } from "../record.ts";
import { type Spot, spotName } from "./catalogue.ts";

export * from "./catalogue.ts";

export type SpotMeasure = {
  /** Characters per minute and the fraction of keys missed. */
  readonly speed: number;
  readonly missRate: number;
  readonly samples: number;
};

/** When closed is false and closedAt is non-null, the spot closed once and is back on the list. */
export type WeakSpot = {
  readonly spot: Spot;
  readonly name: string;
  readonly then: SpotMeasure;
  readonly now: SpotMeasure;
  readonly average: SpotMeasure;
  readonly closed: boolean;
  readonly closedAt: number | null;
};

/** Stub for 4a. Open spots in priority order, followed by closed spots. */
export function spots(records: readonly TypedVerse[]): readonly WeakSpot[] {
  if (!records.some((row) => !row.touch)) return [];
  const spot: Spot = { level: "letter", value: "t" };
  return [
    {
      spot,
      name: spotName(spot),
      then: { speed: 150, missRate: 0.15, samples: 30 },
      now: { speed: 180, missRate: 0.1, samples: 50 },
      average: { speed: 250, missRate: 0.04, samples: 500 },
      closed: false,
      closedAt: null,
    },
  ];
}
