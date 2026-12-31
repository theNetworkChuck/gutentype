import { type History } from "../history.ts";
import { type TypedVerse } from "../record.ts";
import { type Spot, spotId, spotName } from "./catalogue.ts";
import {
  type Baseline,
  cannotBeWorse,
  isMissedMore,
  isRival,
  isSlower,
  isWorse,
  judge,
  type Judgement,
  Latest,
  Level,
  ownKind,
  type Sample,
  spotWindow,
  without,
} from "./judge.ts";
import { type Bucket, reading } from "./reading.ts";
import { compared } from "./reason.ts";

export * from "./catalogue.ts";
export { spotPlaces } from "./places.ts";

export type SpotMeasure = {
  /** Characters per minute and the fraction of keys missed. */
  readonly speed: number;
  readonly missRate: number;
  /** Keys. */
  readonly samples: number;
};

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
  /** While it is open, what it is compared with. Once it has closed, how it was when it was listed. */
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

/** How many of the latest typings with a record the spots are read from. A past older than that is not compared with. */
export const spotMemory = 2000;

/** The chapter that a cost is said for, and what a spot has to cost in it to be listed. */
const chapterVerses = 40;
const leastMs = 500;
const leastMisses = 1;

type Track = {
  readonly spot: Spot;
  readonly latest: Latest;
  /** Its readings from before the window, but none from while it was open: that is not a level to come back to. */
  readonly past: Map<Bucket, Level>;
  pastReadings: number;
  keys: number;
  open: boolean;
  against: CoachSpot["against"];
  /** How it was when it was last listed, and compared with what. */
  listed: {
    readonly level: SpotLevel;
    readonly against: CoachSpot["against"];
  } | null;
  closedAt: number | null;
};

/** The spots of some records while they are worked out, which can be done in parts so that a page can answer between. */
export type SpotSearch = {
  /** Null until it is done. */
  readonly found: readonly CoachSpot[] | null;
  /** Goes on for about so many milliseconds, and says whether it is done. */
  work(ms: number): boolean;
};

type Known = SpotSearch & { readonly records: readonly TypedVerse[] };

/**
 * By the latest record. A page has a new history each time it has read more, mostly with the same records at its end,
 * and nothing but those decides the spots.
 */
const known = new WeakMap<TypedVerse, Known>();

/** The one search for the records of a history, however far it is. */
export function spotSearch({ typings }: History): SpotSearch {
  const records: TypedVerse[] = [];
  for (let i = typings.length - 1; i >= 0 && records.length < spotMemory; i--) {
    const { record } = typings[i];
    if (record) records.push(record);
  }
  if (records.length === 0) return { found: [], work: () => true };
  const [latest] = records;
  records.reverse();
  let search = known.get(latest);
  if (
    search?.records.length !== records.length ||
    search.records.some((record, i) => record !== records[i])
  ) {
    search = searchOf(records);
    known.set(latest, search);
  }
  return search;
}

function searchOf(records: readonly TypedVerse[]): Known {
  const steps = findSpots(records);
  let found: readonly CoachSpot[] | null = null;
  let ended = false;
  return {
    records,
    get found() {
      return found;
    },
    work(ms) {
      const end = performance.now() + ms;
      while (!ended) {
        const { done, value } = steps.next();
        if (done) {
          found = value;
          ended = true;
        } else if (performance.now() >= end) break;
      }
      return ended;
    },
  };
}

/** The open spots, the dearest first and five at most, then the closed ones, the latest closed first. */
export function coachSpots(history: History): readonly CoachSpot[] {
  const search = spotSearch(history);
  search.work(Infinity);
  return search.found!;
}

/** Stops after every verse, for whoever has something else to do. */
function* findSpots(
  records: readonly TypedVerse[],
): Generator<undefined, readonly CoachSpot[], undefined> {
  const tracks = new Map<string, Track>();
  let verses = 0;

  const baselineOf = (track: Track, samples: readonly Sample[]): Baseline =>
    track.against === "own-past"
      ? (bucket) => track.past.get(bucket)
      : ownKind(samples);
  const costOf = ({ keys }: Track, { now, was }: Judgement): SpotCost => {
    const inChapter = (keys / verses) * chapterVerses;
    const timed = inChapter * (now.timed / now.keys);
    return {
      ms: Math.max(0, timed * (now.ms / now.timed - was.ms)),
      misses: Math.max(0, inChapter * (now.misses / now.keys - was.missRate)),
    };
  };
  const isDear = ({ ms, misses }: SpotCost) =>
    ms >= leastMs || misses >= leastMisses;
  const isSpot = (track: Track, judged: Judgement) =>
    ((isWorse(judged.pace) && isSlower(judged)) || isWorse(judged.missed)) &&
    isDear(costOf(track, judged));

  /** One cause for the keys that spots share: is it still one without the keys of those that account for more? */
  function isOwnCause(id: string, track: Track, { strength }: Judgement) {
    const recent = track.latest.samples;
    const others = new Set<string>();
    for (const { reading } of recent) {
      for (const position of reading.groups.get(id)!.positions) {
        for (const label of reading.labels[position]) others.add(label);
      }
    }
    others.delete(id);
    const claimed = new Set<string>();
    for (const other of others) {
      const samples = recent.flatMap(({ reading }) => {
        const group = reading.groups.get(other);
        return group ? [{ reading, parts: group.parts }] : [];
      });
      const rival = tracks.get(other)!;
      const judged = judge(samples, baselineOf(rival, samples));
      if (
        judged &&
        isRival(judged) &&
        (judged.strength > strength ||
          (judged.strength === strength && other < id))
      ) {
        claimed.add(other);
      }
    }
    if (claimed.size === 0) return true;
    const rest = recent.map((sample) => without(sample, id, claimed));
    const left = judge(rest, baselineOf(track, recent));
    if (!left) return false;
    const now = recent.reduce(
      (n, { reading }) => n + reading.groups.get(id)!.positions.length,
      0,
    );
    const share = { ...track, keys: (track.keys * left.now.keys) / now };
    return isSpot(share, left);
  }

  for (const record of records) {
    const row = reading(record);
    verses++;
    // Every spot of the verse first: they are compared with each other below.
    for (const [id, { spot, parts, positions }] of row.groups) {
      let track = tracks.get(id);
      if (!track) {
        track = {
          spot,
          latest: new Latest(),
          past: new Map(),
          pastReadings: 0,
          keys: 0,
          open: false,
          against: "own-kind",
          listed: null,
          closedAt: null,
        };
        tracks.set(id, track);
      }
      const { past } = track;
      track.keys += positions.length;
      const old = track.latest.push({ reading: row, parts });
      if (!old || track.open) continue;
      track.pastReadings++;
      for (const [bucket, part] of old.parts) {
        let level = past.get(bucket);
        if (!level) past.set(bucket, (level = new Level()));
        level.add(part, old.reading);
      }
      track.against =
        track.pastReadings >= spotWindow ? "own-past" : "own-kind";
    }
    for (const id of row.groups.keys()) {
      const track = tracks.get(id)!;
      const recent = track.latest.samples;
      if (recent.length < spotWindow) continue;
      if (
        !track.open &&
        track.against === "own-past" &&
        !track.latest.mayBeWorse(track.past)
      )
        continue;
      const baseline = baselineOf(track, recent);
      if (!track.open && cannotBeWorse(recent, baseline)) continue;
      const judged = judge(recent, baseline);
      if (!judged) continue;
      if (track.open) {
        if (!isSlower(judged) && !isMissedMore(judged)) {
          track.open = false;
          track.closedAt = record.finishedAt;
        }
      } else if (isSpot(track, judged) && isOwnCause(id, track, judged)) {
        track.open = true;
        track.listed = {
          level: levelNow(track, judged),
          against: track.against,
        };
      }
    }
    yield;
  }

  const open: CoachSpot[] = [];
  const closed: CoachSpot[] = [];
  for (const [id, track] of tracks) {
    const { spot, listed, closedAt } = track;
    if (!listed) continue;
    const recent = track.latest.samples;
    const { against } = listed;
    const judged = judge(recent, baselineOf(track, recent));
    if (!judged) continue;
    const cost = costOf(track, judged);
    if (track.open && !(isDear(cost) && isOwnCause(id, track, judged)))
      continue;
    (track.open ? open : closed).push({
      spot,
      name: spotName(spot),
      against,
      was: track.open ? levelWas(judged) : listed.level,
      now: levelNow(track, judged),
      cost,
      reason: reasonOf(track, against, judged, cost),
      open: track.open,
      closedAt,
    });
  }
  open.sort(
    (a, b) =>
      b.cost.ms - a.cost.ms ||
      b.cost.misses - a.cost.misses ||
      (spotId(a.spot) < spotId(b.spot) ? -1 : 1),
  );
  closed.sort((a, b) => b.closedAt! - a.closedAt!);
  return [...open.slice(0, spotsListed), ...closed];
}

const levelNow = (
  { latest: { samples } }: Track,
  { now }: Judgement,
): SpotLevel => ({
  speed: (60_000 * now.timed) / now.ms,
  missRate: now.misses / now.keys,
  samples: now.keys,
  from: samples[0].reading.finishedAt,
  to: samples.at(-1)!.reading.finishedAt,
});

const levelWas = ({ was, samples, from, to }: Judgement): SpotLevel => ({
  speed: 60_000 / was.ms,
  missRate: was.missRate,
  samples,
  from,
  to,
});

function reasonOf(
  { spot, open, latest }: Track,
  against: CoachSpot["against"],
  judged: Judgement,
  cost: SpotCost,
): string {
  const than = compared(spot, against, latest.samples);
  if (!open)
    return `back ${against === "own-past" ? "where" : "level with"} ${than}`;
  const how = [
    { words: "slower", so: isSlower(judged), dear: cost.ms >= leastMs },
    {
      words: "missed more often",
      so: isMissedMore(judged),
      dear: cost.misses >= leastMisses,
    },
  ].filter(({ so }) => so);
  // A difference too small to put it on the list by itself is not why it is there.
  const why = how.some(({ dear }) => dear) ? how.filter((x) => x.dear) : how;
  return `${why.map(({ words }) => words).join(" and ")} than ${than}`;
}
