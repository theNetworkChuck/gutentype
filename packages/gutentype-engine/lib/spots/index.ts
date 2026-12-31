import { type History as ReadHistory } from "../history.ts";
import { occurrences } from "../lessons/occurrences.ts";
import { type TypedVerse } from "../record.ts";
import { type Span } from "../words.ts";
import { type Spot, spotId, spotName } from "./catalogue.ts";
import { minimumCost, spotWindow, supported } from "./evidence.ts";
import { type Counts, counts, reader, type Reading } from "./reading.ts";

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

type Observation = { record: TypedVerse; target: Counts; all: Counts };
type History = {
  recent: Observation[];
  target: Counts;
  all: Counts;
  item?: WeakSpot;
};

function accumulate(sum: Counts, value: Counts, sign: 1 | -1) {
  sum.samples += sign * value.samples;
  sum.keys += sign * value.keys;
  sum.intervals += sign * value.intervals;
  sum.ms += sign * value.ms;
  sum.misses += sign * value.misses;
}

function measure(sum: Counts): SpotMeasure {
  return {
    samples: sum.samples,
    speed: (60_000 * sum.intervals) / sum.ms,
    missRate: sum.misses / sum.keys,
  };
}

function advance(
  history: History,
  sample: Observation,
  spot: Spot,
  read: (record: TypedVerse) => Reading,
) {
  const { recent, target, all, item } = history;
  recent.push(sample);
  accumulate(target, sample.target, 1);
  accumulate(all, sample.all, 1);
  if (recent.length < spotWindow) return;
  if (recent.length > spotWindow) {
    const expired = recent.shift()!;
    accumulate(target, expired.target, -1);
    accumulate(all, expired.all, -1);
  }
  // A target seen only at verse starts has no measurable speed.
  if (!target.ms) return;
  const now = measure(target);
  const average = measure(all);
  const delay = average.speed / now.speed - 1;
  const errors = now.missRate - average.missRate;
  let closed = item?.closed ?? false;
  let closedAt = item?.closedAt ?? null;
  if (!item || closed) {
    if (
      delay + errors >= minimumCost &&
      supported(
        spotId(spot),
        recent.map(({ record }) => read(record)),
        average,
      )
    ) {
      closed = false;
    } else if (!item) {
      return;
    }
  } else if (delay <= 0 && errors <= 0) {
    closed = true;
    closedAt = sample.record.finishedAt;
  }
  history.item = {
    spot,
    name: spotName(spot),
    then: item?.then ?? now,
    now,
    average,
    closed,
    closedAt,
  };
}

// Rank in twentieths of an extra key. Reserve four places each for spots
// driven by delay and by mistakes. Never pad an empty half with noise.
function priority({ now, average }: WeakSpot) {
  const delay = Math.max(0, average.speed / now.speed - 1);
  const errors = Math.max(0, now.missRate - average.missRate);
  return { rank: Math.round((delay + errors) * 20), slow: delay >= errors };
}

/** Open spots in priority order, followed by closed spots, most recent closure first. */
export function spots(records: readonly TypedVerse[]): readonly WeakSpot[] {
  const histories = new Map<string, History>();
  // Sparse, overlapping targets revisit much older rows than common letters.
  const read = reader(512);
  const keyboard = records
    .filter((record) => !record.touch)
    .sort((a, b) => a.finishedAt - b.finishedAt);
  for (const record of keyboard) {
    const { all, groups } = read(record);
    for (const [id, { spot, total }] of groups) {
      let history = histories.get(id);
      if (!history) {
        history = { recent: [], target: counts(), all: counts() };
        histories.set(id, history);
      }
      advance(history, { record, target: total, all }, spot, read);
    }
  }
  const open: WeakSpot[] = [];
  const closed: WeakSpot[] = [];
  for (const { item } of histories.values()) {
    if (item) (item.closed ? closed : open).push(item);
  }
  open.sort(
    (a, b) =>
      priority(b).rank - priority(a).rank ||
      spotId(a.spot).localeCompare(spotId(b.spot)),
  );
  closed.sort((a, b) => b.closedAt! - a.closedAt!);
  let slow = 0;
  let missed = 0;
  return open
    .filter((item) => (priority(item).slow ? ++slow <= 4 : ++missed <= 4))
    .concat(closed);
}

/** Some readings of a spot: the speed of its keys, stops left out, and the fraction of them missed. */
export type SpotLevel = SpotMeasure & {
  /** When the first and the last verse in it were finished. */
  readonly from: number;
  readonly to: number;
};

/** What a spot costs in a chapter of 40 verses, over what it is compared with. Neither is ever below 0. */
export type SpotCost = {
  /** Milliseconds: the extra time at each place, and what its misses took to put right. The list goes by this. */
  readonly ms: number;
  /** Missed keys. */
  readonly misses: number;
};

/**
 * A spot judged against its own past or its own kind, never against the average key (ISC-188). When `open` is false it
 * has come back and `closedAt` says when; when `open` is true and `closedAt` is not null, it closed once and slipped.
 */
export type CoachSpot = {
  readonly spot: Spot;
  readonly name: string;
  /** What it is compared with: its own readings before the latest window, or the person's other typing of its kind. */
  readonly against: "own-past" | "own-kind";
  readonly was: SpotLevel;
  readonly now: SpotLevel;
  readonly cost: SpotCost;
  /** Why it is listed, in words: "slower than your own capitals were". Lower case first, no full stop. */
  readonly reason: string;
  readonly open: boolean;
  readonly closedAt: number | null;
};

/** How many open spots are listed at most. */
export const spotsListed = 5;

/** The open spots, the dearest first and five at most, then the closed ones, the latest closed first. */
export function coachSpots(history: ReadHistory): readonly CoachSpot[] {
  void history;
  return [];
}

/**
 * Every place a spot comes in a verse, in order, in code points. The spots count these same places, and a drill takes
 * its phrases from them.
 */
export function spotPlaces(verse: string, spot: Spot): readonly Span[] {
  const points = (units: number) => [...verse.slice(0, units)].length;
  return occurrences(verse, spot).map(([start, end]) => [
    points(start),
    points(end),
  ]);
}
