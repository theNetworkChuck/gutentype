import { type Keystroke, type TypedVerse } from "../record.ts";
import { type Spot, spotId } from "./catalogue.ts";

export type Counts = {
  samples: number;
  keys: number;
  misses: number;
  intervals: number;
  ms: number;
};

export const counts = (): Counts => ({
  samples: 0,
  keys: 0,
  misses: 0,
  intervals: 0,
  ms: 0,
});

function include(sum: Counts, key: Keystroke, index: number) {
  sum.keys++;
  if (key.wrong !== undefined) sum.misses++;
  // The first key has no preceding timestamp. It still counts for accuracy.
  if (index > 0) {
    sum.intervals++;
    sum.ms += key.ms;
  }
}

type Group = {
  spot: Spot;
  total: Counts;
  positions: number[];
};

export type Reading = {
  keys: readonly Keystroke[];
  all: Counts;
  groups: Map<string, Group>;
  labels: string[][];
};

const letter = (char?: string) => char != null && /\p{L}/u.test(char);

/** One pass over code points. Keep the positions so overlapping names can compete for the same keys. */
function reading({ keys }: TypedVerse): Reading {
  const all = counts();
  const groups = new Map<string, Group>();
  function add(spot: Spot, i: number, end = i + 1) {
    const id = spotId(spot);
    let group = groups.get(id);
    if (!group) {
      group = { spot, total: counts(), positions: [] };
      groups.set(id, group);
    }
    // A whole word contributes one sample but all its keys to speed and accuracy.
    group.total.samples++;
    for (; i < end; i++) {
      group.positions.push(i);
      include(group.total, keys[i], i);
    }
  }

  const char = (i: number) => keys[i]?.expected;
  const apostrophe = (i: number) =>
    /['’]/u.test(char(i)) && letter(char(i - 1)) && letter(char(i + 1));
  let wordEnd = 0;
  let afterPeriod = false;
  for (const [i, key] of keys.entries()) {
    const ch = key.expected;
    include(all, key, i);
    if (letter(ch)) {
      add({ level: "letter", value: ch.toLowerCase() }, i);
      if (i >= wordEnd) {
        wordEnd = i + 1;
        let word = ch;
        while (letter(char(wordEnd)) || apostrophe(wordEnd)) {
          word += char(wordEnd++);
        }
        add(
          { level: "word", value: word.toLowerCase().replaceAll("’", "'") },
          i,
          wordEnd,
        );
        add({ level: "pattern", value: "word-start" }, i);
      }
    }
    if (/\p{Lu}/u.test(ch)) {
      add({ level: "symbol", value: "capitals" }, i);
      add({ level: "symbol", value: ch }, i);
      if (afterPeriod) add({ level: "pattern", value: "after-period" }, i);
    }
    if (/\p{P}/u.test(ch)) {
      add({ level: "symbol", value: "punctuation" }, i);
      add({ level: "symbol", value: ch }, i);
    }
    if (char(i - 1) === ",") add({ level: "pattern", value: "after-comma" }, i);
    const quote = /["'“”‘’]/u.test(ch);
    if (quote && !apostrophe(i))
      add({ level: "pattern", value: "quote-marks" }, i);
    if (!quote && !/\s/u.test(ch)) afterPeriod = ch === ".";
    if (keys.length >= 120 && i >= Math.floor((keys.length * 2) / 3)) {
      add({ level: "pattern", value: "last-third" }, i);
    }
  }
  all.samples = keys.length;
  // Most windows never reach the opening threshold. Only invert the
  // positions on readings that actually have overlapping costs to resolve.
  let labels: string[][] | undefined;
  return {
    all,
    groups,
    keys,
    get labels() {
      if (!labels) {
        labels = keys.map((): string[] => []);
        for (const [id, { positions }] of groups) {
          for (const i of positions) labels[i].push(id);
        }
      }
      return labels;
    },
  };
}

/**
 * Keep detailed positions for a few windows only. A rare word can refer
 * back thousands of verses. Rebuild that detail only when the word has
 * enough evidence to open. No readings persist between calls to spots.
 */
export function reader(limit: number) {
  const cache = new Map<TypedVerse, Reading>();
  return (record: TypedVerse): Reading => {
    const found = cache.get(record);
    if (found) return found;
    const row = reading(record);
    if (cache.size === limit) cache.delete(cache.keys().next().value!);
    cache.set(record, row);
    return row;
  };
}
