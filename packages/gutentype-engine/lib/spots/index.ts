import { type TypedVerse } from "../record.ts";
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
