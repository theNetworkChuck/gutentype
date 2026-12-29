import { type Step } from "@keybr/textinput";

export type VerseLocation = {
  readonly pack: string;
  readonly book: string;
  readonly chapter: number;
  readonly verse: number;
};

export type Keystroke = {
  /** One code point of the pack text, before keyboard normalization. */
  readonly expected: string;
  /** Milliseconds since the preceding accepted step, zero for the first. */
  readonly ms: number;
  /** Absent on a hit. A miss keeps only the first wrong key, or null for a skip or deletion. */
  readonly wrong?: string | null;
};

type Finish = VerseLocation & {
  /** Unix milliseconds. A second typing of the same verse is a separate entry. */
  readonly finishedAt: number;
  readonly touch: boolean;
};

export type TypedVerse = Finish & { readonly keys: readonly Keystroke[] };

/** One JSON value per verse. Indices count code points, not UTF-16 units. */
export type CompactKeys = readonly [
  text: string,
  ms: readonly number[],
  misses: readonly (readonly [index: number, wrong: string | null])[],
];

export type CompactVerse = Finish & { readonly keys: CompactKeys };

function finish({
  pack,
  book,
  chapter,
  verse,
  finishedAt,
  touch,
}: Finish): Finish {
  return { pack, book, chapter, verse, finishedAt, touch };
}

/**
 * Read supplies the first wrong key at each position while the events are still available.
 * Keybr keeps only the typo flag. Use the same clock as makeStats: rounding each interval
 * independently, or adding timeToType across corrections, changes the verse's speed.
 */
export function recordVerse(
  row: VerseLocation & { readonly ts: number },
  touch: boolean,
  text: string,
  steps: readonly Step[],
  wrong: ReadonlyMap<number, string>,
): TypedVerse {
  const chars = [...text];
  if (!chars.length || chars.length !== steps.length) {
    throw new RangeError(
      "Expected one step for each character of a finished verse",
    );
  }
  const start = steps[0].timeStamp;
  let previous = 0;
  const keys = steps.map(({ timeStamp, typo }, index) => {
    const elapsed = Math.round(timeStamp - start);
    const ms = elapsed - previous;
    previous = elapsed;
    return stroke(
      chars[index],
      ms,
      typo ? (wrong.get(index) ?? null) : undefined,
    );
  });
  return { ...finish({ ...row, finishedAt: row.ts, touch }), keys };
}

function stroke(
  expected: string,
  ms: number,
  wrong?: string | null,
): Keystroke {
  if (
    !Number.isSafeInteger(ms) ||
    ms < 0 ||
    (wrong != null && !singleChar(wrong))
  ) {
    throw new TypeError("Invalid keystroke");
  }
  return wrong === undefined ? { expected, ms } : { expected, ms, wrong };
}

function singleChar(value: unknown): value is string {
  return (
    typeof value === "string" && value.length <= 2 && [...value].length === 1
  );
}

export function compactKeys(keys: readonly Keystroke[]): CompactKeys {
  let text = "";
  const times: number[] = [];
  const misses: [number, string | null][] = [];
  for (const { expected, ms, wrong } of keys) {
    if (!singleChar(expected) || (wrong != null && !singleChar(wrong))) {
      throw new TypeError("Expected a single character");
    }
    if (wrong !== undefined) misses.push([times.length, wrong]);
    text += expected;
    times.push(ms);
  }
  return [text, times, misses];
}

/** Decode untrusted storage or JSON. The server separately checks the pack text, pace and overlap. */
export function expandKeys(value: unknown): Keystroke[] {
  if (!Array.isArray(value) || value.length !== 3)
    throw new TypeError("Invalid key record");
  const [text, times, misses] = value;
  if (
    typeof text !== "string" ||
    !text ||
    !Array.isArray(times) ||
    times[0] !== 0 ||
    !Array.isArray(misses)
  ) {
    throw new TypeError("Invalid key record");
  }
  const chars = [...text];
  if (chars.length !== times.length)
    throw new RangeError("Missing or extra timing");
  const wrong = new Map<number, string | null>();
  for (const item of misses) {
    if (!Array.isArray(item) || item.length !== 2)
      throw new TypeError("Invalid miss");
    const [index, key] = item;
    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= chars.length ||
      wrong.has(index) ||
      key === undefined ||
      (key != null && !singleChar(key))
    ) {
      throw new TypeError("Invalid miss");
    }
    wrong.set(index, key);
  }
  return chars.map((char, i) => stroke(char, times[i], wrong.get(i)));
}

export function compactVerse(record: TypedVerse): CompactVerse {
  return { ...finish(record), keys: compactKeys(record.keys) };
}

export function expandVerse(value: unknown): TypedVerse {
  if (value == null || typeof value !== "object")
    throw new TypeError("Invalid verse");
  const row = value as CompactVerse;
  if (
    typeof row.pack !== "string" ||
    !row.pack ||
    typeof row.book !== "string" ||
    !row.book ||
    !Number.isSafeInteger(row.chapter) ||
    row.chapter < 1 ||
    !Number.isSafeInteger(row.verse) ||
    row.verse < 1 ||
    !Number.isSafeInteger(row.finishedAt) ||
    row.finishedAt < 0 ||
    typeof row.touch !== "boolean"
  ) {
    throw new TypeError("Invalid verse");
  }
  return { ...finish(row), keys: expandKeys(row.keys) };
}
