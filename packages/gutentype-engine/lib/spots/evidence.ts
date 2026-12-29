import { type SpotMeasure } from "./index.ts";
import { type Reading } from "./reading.ts";

// One observation per finished typing containing the spot. At 32 readings,
// require a quarter of an extra key per key, with support in both halves.
// Repeating a word many times in one bad verse cannot open a spot.
export const spotWindow = 32;
export const minimumCost = 0.25;

/**
 * A delay of one ordinary interval and a mistake both cost one key.
 * Mean excess times sqrt(key count) rewards consistency and coverage:
 * a slow word beats its individual letters, a slow letter across many
 * words beats a word that just happens to contain it.
 */
function strength(
  id: string,
  recent: readonly Reading[],
  average: SpotMeasure,
  claimed?: ReadonlySet<string>,
): number {
  let cost = 0;
  let count = 0;
  let first = 0;
  let split = 0;
  for (let i = 0; i < recent.length; i++) {
    if (i === spotWindow / 2) {
      first = cost;
      split = count;
    }
    const row = recent[i];
    const group = row.groups.get(id);
    if (!group) continue;
    const { total, positions } = group;
    count += total.keys;
    if (!claimed) {
      cost +=
        (total.ms * average.speed) / 60_000 -
        total.intervals +
        total.misses -
        total.keys * average.missRate;
    } else {
      // Shared keys still count in the denominator. A few stray misses
      // among the remaining keys cannot become a new spot by themselves.
      for (const pos of positions) {
        if (row.labels[pos].some((label) => claimed.has(label))) continue;
        const { ms, wrong } = row.keys[pos];
        cost +=
          (pos === 0 ? 0 : (ms * average.speed) / 60_000 - 1) +
          Number(wrong !== undefined) -
          average.missRate;
      }
    }
  }
  if (
    split === 0 ||
    split === count ||
    first < (split * minimumCost) / 2 ||
    cost - first < ((count - split) * minimumCost) / 2 ||
    cost < count * minimumCost
  )
    return 0;
  return cost / Math.sqrt(count);
}

/** Compare only labels sharing a key, on exactly the same set of readings. */
export function supported(
  id: string,
  recent: readonly Reading[],
  average: SpotMeasure,
): boolean {
  const own = strength(id, recent, average);
  if (!own) return false;
  const competitors = new Set<string>();
  for (const row of recent) {
    for (const pos of row.groups.get(id)!.positions) {
      for (const label of row.labels[pos]) competitors.add(label);
    }
  }
  competitors.delete(id);
  const claimed = new Set<string>();
  for (const name of competitors) {
    const other = strength(name, recent, average);
    if (other > own || (other === own && name < id)) claimed.add(name);
  }
  return !claimed.size || strength(id, recent, average, claimed) > 0;
}
