import {
  type Bucket,
  include,
  type Reading,
  type Sum,
  sum,
} from "./reading.ts";

/**
 * How many typings with a spot in them make its latest window. One typing is one reading, however often the spot comes
 * in it, so a word repeated in one bad verse says nothing. With fewer than a window nothing is ever named.
 */
export const spotWindow = 32;

/**
 * A spot is worse when it is so by more than two standard errors of the difference in each half of its window, and by
 * more than 3.5 over the whole of it. Some 60 spots are looked at after every verse, so two alone come up by chance.
 * Seeded typists who never change still have about one spot named and closed again in 530 verses.
 */
const halfErrors = 2;
const wholeErrors = 3.5;
/** And it is back within so many, over the whole window. */
const backErrors = 1;
/** Fewer readings of a kind of key than this, and it is not compared with. */
const leastReadings = 16;
/** Two sums of the same numbers can differ in the last place. */
const rounding = 1e-9;

/** A sum over a count, one pair for each typing, with the standard error that the spread of the typings gives it. */
class Ratio {
  readings = 0;
  value = 0;
  count = 0;
  #vv = 0;
  #vc = 0;
  #cc = 0;

  add(value: number, count: number) {
    if (count === 0) return;
    this.readings++;
    this.value += value;
    this.count += count;
    this.#vv += value * value;
    this.#vc += value * count;
    this.#cc += count * count;
  }

  get mean(): number {
    return this.count > 0 ? this.value / this.count : 0;
  }

  get error(): number {
    const { readings, count, mean } = this;
    if (readings < 2) return Infinity;
    const square = this.#vv - 2 * mean * this.#vc + mean * mean * this.#cc;
    return Math.sqrt((Math.max(0, square) * readings) / (readings - 1)) / count;
  }
}

/** Many readings of keys of one kind. */
export class Level {
  /** The time of a key, in keys of its own verse. */
  readonly pace = new Ratio();
  readonly missed = new Ratio();
  readonly total = sum();
  from = Infinity;
  to = 0;

  add(part: Sum, { pace, finishedAt }: Reading) {
    if (part.keys === 0 || pace === 0) return;
    this.pace.add(part.ms / pace, part.timed);
    this.missed.add(part.misses, part.keys);
    this.total.keys += part.keys;
    this.total.misses += part.misses;
    this.total.timed += part.timed;
    this.total.ms += part.ms;
    this.from = Math.min(this.from, finishedAt);
    this.to = Math.max(this.to, finishedAt);
  }
}

/** One typing's keys of a spot. */
export type Sample = {
  readonly reading: Reading;
  readonly parts: ReadonlyMap<Bucket, Sum>;
};

/** What a spot is compared with: for each kind of key it has, how the person types that kind. */
export type Baseline = (bucket: Bucket) => Level | undefined;

/**
 * The latest window of a spot. Its sums are kept as it moves, so that the many spots that are plainly no worse than
 * they were cost next to nothing to look at: a history has 60 of them in every verse.
 */
export class Latest {
  readonly samples: Sample[] = [];
  readonly #sums = new Map<Bucket, Sum & { pace: number }>();

  /** Gives back the reading that has left the window. */
  push(sample: Sample): Sample | null {
    this.samples.push(sample);
    this.#count(sample, 1);
    if (this.samples.length <= spotWindow) return null;
    const old = this.samples.shift()!;
    this.#count(old, -1);
    return old;
  }

  #count({ reading: { pace }, parts }: Sample, sign: 1 | -1) {
    if (pace === 0) return;
    for (const [bucket, part] of parts) {
      let to = this.#sums.get(bucket);
      if (!to) this.#sums.set(bucket, (to = { ...sum(), pace: 0 }));
      to.keys += sign * part.keys;
      to.misses += sign * part.misses;
      to.timed += sign * part.timed;
      to.ms += sign * part.ms;
      to.pace += (sign * part.ms) / pace;
    }
  }

  /** A first look, with the spread its past had, at half of what `isWorse` asks. */
  mayBeWorse(past: ReadonlyMap<Bucket, Level>): boolean {
    const pace = { by: 0, count: 0, square: 0 };
    const missed = { by: 0, count: 0, square: 0 };
    const add = (
      to: { by: number; count: number; square: number },
      value: number,
      count: number,
      { mean, error, readings }: Ratio,
    ) => {
      if (count === 0 || readings === 0) return;
      to.by += value - count * mean;
      to.count += count;
      to.square += (count * error) ** 2 * (readings / spotWindow);
    };
    for (const [bucket, part] of this.#sums) {
      const level = past.get(bucket);
      if (!level || level.missed.readings < leastReadings) continue;
      add(pace, part.pace, part.timed, level.pace);
      add(missed, part.misses, part.keys, level.missed);
    }
    return [pace, missed].some(
      ({ by, count, square }) =>
        count > 0 && by > (wholeErrors / 2) * Math.sqrt(square) + rounding,
    );
  }
}

/** The person's other keys of the same kind, over the same verses. */
export function ownKind(samples: readonly Sample[]): Baseline {
  const levels = new Map<Bucket, Level>();
  for (const { parts } of samples) {
    for (const bucket of parts.keys())
      if (!levels.has(bucket)) levels.set(bucket, new Level());
  }
  for (const { reading, parts } of samples) {
    for (const [bucket, level] of levels) {
      const pool = reading.pools.get(bucket);
      if (!pool) continue;
      const own = parts.get(bucket);
      level.add(
        own
          ? {
              keys: pool.keys - own.keys,
              misses: pool.misses - own.misses,
              timed: pool.timed - own.timed,
              ms: pool.ms - own.ms,
            }
          : pool,
        reading,
      );
    }
  }
  return (bucket) => levels.get(bucket);
}

/** How much more than what it is compared with, and the standard error of that. */
type Excess = { readonly by: number; readonly error: number };
type Test = Excess & { readonly halves: readonly Excess[] };

export type Judgement = {
  readonly pace: Test;
  readonly missed: Test;
  /** The keys that could be compared, as they are now. */
  readonly now: Sum;
  /** What the same keys would be at the level compared with: milliseconds and misses a key. */
  readonly was: { readonly ms: number; readonly missRate: number };
  /** The keys compared with, and when they were typed. */
  readonly samples: number;
  readonly from: number;
  readonly to: number;
  /** A slow key and a missed one weigh the same, and many keys a little worse can weigh more than one much worse. */
  readonly strength: number;
};

/**
 * Compare the latest readings of a spot with a level, kind of key by kind of key: more capitals than before make
 * nobody slower. How fast each verse went as a whole is taken out of the times, because it is not the spot's doing.
 */
export function judge(
  samples: readonly Sample[],
  baseline: Baseline,
): Judgement | null {
  const half = Math.ceil(samples.length / 2);
  const pace = [new Ratio(), new Ratio(), new Ratio()];
  const missed = [new Ratio(), new Ratio(), new Ratio()];
  const now = sum();
  let seen = 0;
  let wasMs = 0;
  let wasMisses = 0;
  const used = new Map<Bucket, { level: Level; keys: number; timed: number }>();
  for (const [i, { reading, parts }] of samples.entries()) {
    if (reading.pace === 0) continue;
    let time = 0;
    let timed = 0;
    let misses = 0;
    let keys = 0;
    for (const [bucket, part] of parts) {
      seen += part.keys;
      const level = baseline(bucket);
      if (!level || level.missed.readings < leastReadings) continue;
      const { mean } = level.pace;
      time += part.ms / reading.pace - part.timed * mean;
      timed += part.timed;
      misses += part.misses - part.keys * level.missed.mean;
      keys += part.keys;
      now.keys += part.keys;
      now.misses += part.misses;
      now.timed += part.timed;
      now.ms += part.ms;
      const { total } = level;
      if (total.timed > 0) wasMs += (part.timed * total.ms) / total.timed;
      wasMisses += part.keys * level.missed.mean;
      let share = used.get(bucket);
      if (!share) used.set(bucket, (share = { level, keys: 0, timed: 0 }));
      share.keys += part.keys;
      share.timed += part.timed;
    }
    for (const part of [0, i < half ? 1 : 2]) {
      pace[part].add(time, timed);
      missed[part].add(misses, keys);
    }
  }
  // Most of the spot's keys must have something to be compared with.
  if (now.timed === 0 || now.keys * 2 < seen) return null;
  let paceError = 0;
  let missedError = 0;
  let count = 0;
  let from = Infinity;
  let to = 0;
  for (const { level, keys, timed } of used.values()) {
    if (timed > 0) paceError += ((timed / now.timed) * level.pace.error) ** 2;
    missedError += ((keys / now.keys) * level.missed.error) ** 2;
    count += level.total.keys;
    from = Math.min(from, level.from);
    to = Math.max(to, level.to);
  }
  const test = (ratios: readonly Ratio[], compared: number): Test => {
    const [whole, ...halves] = ratios.map((ratio) => ({
      by: ratio.mean,
      error: Math.sqrt(ratio.error ** 2 + compared),
    }));
    return { ...whole, halves };
  };
  return {
    pace: test(pace, paceError),
    missed: test(missed, missedError),
    now,
    was: { ms: wasMs / now.timed, missRate: wasMisses / now.keys },
    samples: count,
    from,
    to,
    strength: (pace[0].value + missed[0].value) / Math.sqrt(now.keys),
  };
}

const over = ({ by, error }: Excess, errors: number) =>
  by > errors * error + rounding;

/** Worse than what it is compared with, and all through the window. */
export const isWorse = (test: Test): boolean =>
  over(test, wholeErrors) &&
  test.halves.every((half) => over(half, halfErrors));

/** Worse by enough to be what another spot's keys have in common, though not by itself to be listed. */
export const isRival = ({ pace, missed }: Judgement): boolean =>
  over(pace, halfErrors) || over(missed, halfErrors);

/** What is left of a difference once it is as small as chance makes it. */
export const isSlower = ({ pace, now, was }: Judgement): boolean =>
  over(pace, backErrors) && now.ms / now.timed > was.ms + rounding;
export const isMissedMore = ({ missed }: Judgement): boolean =>
  over(missed, backErrors);

/**
 * What `isWorse` asks of the whole window, before the spread of what it is compared with is counted, which only asks
 * for more. So what fails here fails there, and most of what is looked at does, for a part of the work of `judge`.
 */
export function cannotBeWorse(
  samples: readonly Sample[],
  baseline: Baseline,
): boolean {
  const pace = new Ratio();
  const missed = new Ratio();
  for (const { reading, parts } of samples) {
    if (reading.pace === 0) continue;
    let time = 0;
    let timed = 0;
    let misses = 0;
    let keys = 0;
    for (const [bucket, part] of parts) {
      const level = baseline(bucket);
      if (!level || level.missed.readings < leastReadings) continue;
      time += part.ms / reading.pace - part.timed * level.pace.mean;
      timed += part.timed;
      misses += part.misses - part.keys * level.missed.mean;
      keys += part.keys;
    }
    pace.add(time, timed);
    missed.add(misses, keys);
  }
  // Two ways to the same number can differ in the last place, and this one must never be the stricter.
  const fails = ({ mean, error }: Ratio) =>
    !(mean > wholeErrors * error * (1 - rounding));
  return fails(pace) && fails(missed);
}

/** The keys of a spot in one typing that belong to none of some other spots. */
export function without(
  { reading }: Sample,
  id: string,
  others: ReadonlySet<string>,
): Sample {
  const parts = new Map<Bucket, Sum>();
  const { positions, buckets } = reading.groups.get(id)!;
  for (const [i, position] of positions.entries()) {
    if (reading.labels[position].some((label) => others.has(label))) continue;
    let part = parts.get(buckets[i]);
    if (!part) parts.set(buckets[i], (part = sum()));
    include(part, reading.keys[position], position);
  }
  return { reading, parts };
}
