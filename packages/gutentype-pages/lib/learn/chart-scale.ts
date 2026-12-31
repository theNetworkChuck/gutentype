/*
 * The sums behind the chart of every verse: how high it reaches, and where its days begin. A history can hold the whole
 * Bible, so each of them goes through it once.
 */

export type Scale = {
  readonly low: number;
  readonly high: number;
  /** Round numbers inside it. */
  readonly ticks: readonly number[];
};

const steps = [1, 2, 5, 10, 25, 50, 100, 250];

/**
 * From the lowest to the highest, but a value far below the others does not press them flat: `low` stays above it, and
 * the chart says in words how many there are. Far is more than twice the spread of the middle half below that half.
 */
export function scaleOf(
  values: readonly number[],
  {
    least,
    most = Infinity,
  }: {
    /** The scale is never shorter than this, so that a small swing is not drawn as a large one. */
    readonly least: number;
    /** Nothing can be above it. */
    readonly most?: number;
  },
): Scale {
  const sorted = Float64Array.from(values).sort();
  const at = (part: number) => sorted[Math.round(part * (sorted.length - 1))];
  const far = at(0.25) - 2 * (at(0.75) - at(0.25));
  let low = Math.max(at(0), Math.min(far, at(1) - least));
  let high = at(1);
  const short = least - (high - low);
  if (short > 0) {
    high = Math.min(most, high + short / 2);
    low = high - least;
  }
  low = Math.max(0, Math.floor(low));
  high = Math.min(most, Math.ceil(high));
  const step = steps.find((step) => (high - low) / step <= 5) ?? 500;
  const ticks = [];
  for (let t = Math.ceil(low / step) * step; t <= high; t += step) {
    ticks.push(t);
  }
  return { low, high, ticks };
}

/** The index of the first typing of each day, by the browser's calendar. The moments are in order. */
export function dayStarts(moments: readonly number[]): readonly number[] {
  const starts: number[] = [];
  let midnight = -Infinity;
  moments.forEach((at, i) => {
    if (at < midnight) return;
    starts.push(i);
    midnight = new Date(at).setHours(24, 0, 0, 0);
  });
  return starts;
}
