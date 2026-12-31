import { XorShift128Plus } from "@keybr/rand";
import {
  type Keystroke,
  type TypedVerse,
  type VerseLocation,
} from "./record.ts";
import { type Spot } from "./spots/catalogue.ts";

/** A multiplier on time and an absolute probability. Specify just one to isolate that effect. */
export type Weakness = {
  readonly spot: Spot;
  readonly slowdown?: number;
  readonly missRate?: number;
};

export type TypistOptions = {
  readonly seed: number;
  readonly wpm?: number;
  readonly missRate?: number;
  /** Uniform variation either side of the mean interval, as a fraction. */
  readonly jitter?: number;
};

export type Typist = {
  type(text: string): Keystroke[];
  verse(
    ref: VerseLocation,
    text: string,
    finishedAt: number,
    touch?: boolean,
  ): TypedVerse;
};

type Cost = { slowdown: number; missRate: number };

function motor({
  seed,
  wpm = 50,
  missRate = 0.02,
  jitter = 0.15,
}: TypistOptions) {
  if (
    !Number.isSafeInteger(seed) ||
    !Number.isFinite(wpm) ||
    wpm <= 0 ||
    !(jitter >= 0 && jitter < 1) ||
    !(missRate >= 0 && missRate <= 1)
  ) {
    throw new RangeError("Invalid typist");
  }
  const random = XorShift128Plus(seed);
  const base = { slowdown: 1, missRate };
  function cost(plant: Weakness): Cost {
    const both = plant.slowdown == null && plant.missRate == null;
    const delay = plant.slowdown ?? (both ? 1.8 : 1);
    const rate = plant.missRate ?? (both ? Math.max(0.18, missRate) : missRate);
    if (
      !Number.isFinite(delay) ||
      delay < 1 ||
      !(rate >= missRate && rate <= 1) ||
      (delay === 1 && rate === missRate)
    )
      throw new RangeError("Expected a slower or less accurate spot");
    return { slowdown: delay, missRate: rate };
  }
  function press(
    expected: string,
    index: number,
    { slowdown, missRate }: Cost,
  ): Keystroke {
    const interval =
      (12_000 / wpm) * slowdown * (1 + (random() * 2 - 1) * jitter);
    const ms = index === 0 ? 0 : Math.max(1, Math.round(interval));
    // Always draw the same number of variates per position for paired comparisons.
    const missed = random() < missRate;
    const key = String.fromCharCode(97 + Math.floor(random() * 26));
    return missed
      ? {
          expected,
          ms,
          wrong: key === expected ? (key === "z" ? "a" : "z") : key,
        }
      : { expected, ms };
  }
  return { base, cost, press };
}

const letter = (char: string | undefined) =>
  char != null && /\p{L}/u.test(char);
const apostrophe = (chars: readonly string[], i: number) =>
  /['’]/u.test(chars[i]) && letter(chars[i - 1]) && letter(chars[i + 1]);

/**
 * Ground truth for the experiment. No detector, index or lesson-builder code here.
 * One whole word is one practice opportunity, even though it affects multiple keys.
 * All positions are measured in code points. Each supplied verse has its own boundaries.
 */
function* targets(
  chars: readonly string[],
  { level, value }: Spot,
): Generator<[number, number]> {
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (level === "word" || (level === "pattern" && value === "word-start")) {
      if (!letter(ch)) continue;
      let end = i + 1;
      while (letter(chars[end]) || apostrophe(chars, end)) end++;
      if (level === "pattern") yield [i, i + 1];
      else if (
        chars.slice(i, end).join("").toLowerCase().replaceAll("’", "'") ===
        value.replaceAll("’", "'")
      )
        yield [i, end];
      i = end - 1;
      continue;
    }
    let hit = false;
    if (level === "letter") hit = ch.toLowerCase() === value;
    if (level === "symbol") {
      hit =
        value === "capitals"
          ? /\p{Lu}/u.test(ch)
          : value === "punctuation"
            ? /\p{P}/u.test(ch)
            : ch === value;
    }
    if (level === "pattern") {
      switch (value) {
        case "after-comma":
          hit = chars[i - 1] === ","; // Includes the space when there is one.
          break;
        case "after-period": {
          let j = i - 1;
          while (j >= 0 && /[\s"'“”‘’]/u.test(chars[j])) j--;
          hit = chars[j] === "." && /\p{Lu}/u.test(ch);
          break;
        }
        case "quote-marks":
          hit = /["'“”‘’]/u.test(ch) && !apostrophe(chars, i);
          break;
        case "last-third":
          hit = chars.length >= 120 && i >= Math.floor((chars.length * 2) / 3);
          break;
      }
    }
    if (hit) yield [i, i + 1];
  }
}

/** Stable abilities for making records. Only the exam below changes abilities with practice. */
export function makeTypist(
  options: TypistOptions & { readonly weaknesses?: readonly Weakness[] },
): Typist {
  const { base, cost, press } = motor(options);
  const plants = (options.weaknesses ?? []).map((plant) => ({
    spot: plant.spot,
    ...cost(plant),
  }));
  function type(text: string): Keystroke[] {
    const chars = [...text];
    const costs = chars.map(() => ({ ...base }));
    for (const plant of plants) {
      for (const [start, end] of targets(chars, plant.spot)) {
        for (let i = start; i < end; i++) {
          // Overlapping plants cannot compound into a third, larger penalty.
          costs[i].slowdown = Math.max(costs[i].slowdown, plant.slowdown);
          costs[i].missRate = Math.max(costs[i].missRate, plant.missRate);
        }
      }
    }
    return chars.map((ch, i) => press(ch, i, costs[i]));
  }
  return {
    type,
    verse: (
      { pack, book, chapter, verse },
      text,
      finishedAt,
      touch = false,
    ) => ({ pack, book, chapter, verse, finishedAt, touch, keys: type(text) }),
  };
}

/** The histories the coach is tested on: a first verse, a first sitting, the counts near a limit, the whole Bible. */
export const historyCounts = [1, 12, 87, 99, 530, 31_102] as const;

export type HistoryOptions = {
  readonly seed?: number;
  /** When the last verse is finished, Unix milliseconds. Every other verse is before it, and none overlap. */
  readonly until: number;
  /** The mean speed, and how much it swings from verse to verse: one standard deviation, in words a minute. */
  readonly wpm?: number;
  readonly swing?: number;
  readonly missRate?: number;
  readonly weaknesses?: readonly Weakness[];
  /** Verses in one sitting. There is one sitting a day, and the last one ends at `until`. */
  readonly perDay?: number;
};

/**
 * A made-up person's typing of these verses, one after the other in the order given and flat from the first to the last:
 * the speed swings from verse to verse, and nothing gets better or worse. The same options give the same typing.
 */
export function typeHistory(
  verses: readonly (VerseLocation & { readonly text: string })[],
  {
    seed = 530,
    until,
    wpm = 90,
    swing = 14,
    missRate = 0.025,
    weaknesses,
    perDay = 30,
  }: HistoryOptions,
): TypedVerse[] {
  if (!Number.isSafeInteger(perDay) || perDay < 1)
    throw new RangeError("Invalid sitting");
  const random = XorShift128Plus(seed);
  const typed = verses.map((verse, i) => {
    const swung =
      Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
    return makeTypist({
      seed: seed + i + 1,
      wpm: Math.min(200, Math.max(30, wpm + swing * swung)),
      missRate,
      weaknesses,
    }).verse(verse, verse.text, 0);
  });
  const pause = 5000;
  let end = until;
  for (let i = typed.length - 1; i >= 0; i--) {
    const later = typed.length - 1 - i;
    if (later % perDay === 0) end = until - (later / perDay) * 86_400_000;
    typed[i] = { ...typed[i], finishedAt: end };
    end -= typed[i].keys.reduce((sum, { ms }) => sum + ms, pause);
  }
  return typed;
}

export type ExamResult = {
  readonly keys: number;
  readonly lessons: number;
  readonly closed: boolean;
};

/**
 * ISC-173. Both arms supply only text, one string per verse or drill. The first lesson is 0.
 * A clean occurrence earns one repetition, a corrected one half. The planted excess delay
 * and miss probability fall linearly to zero at 24 repetitions. A miss costs one extra key.
 * Stop on the closing key, even mid-lesson. Exhaustion or the cap is a censored result,
 * never a win. These are simulation assumptions, not predictions about real learners.
 */
export function keysToClose(
  options: TypistOptions & {
    readonly weakness: Weakness;
    readonly maxKeys?: number;
  },
  nextLesson: (index: number) => string | readonly string[] | null,
): ExamResult {
  const { base, cost, press } = motor(options);
  const initial = cost(options.weakness);
  const maxKeys = options.maxKeys ?? 100_000;
  if (!Number.isSafeInteger(maxKeys) || maxKeys <= 0)
    throw new RangeError("Invalid key limit");
  // The starting penalty is the typist's own, fixed before a lesson provider runs.
  const spot = { ...options.weakness.spot };
  const repetitions = 24;
  let left = repetitions;
  let current = initial;
  let keys = 0;
  let lessons = 0;
  while (keys < maxKeys) {
    const lesson = nextLesson(lessons);
    if (lesson == null) break;
    const texts = typeof lesson === "string" ? [lesson] : lesson;
    if (!texts.some((text) => text.length > 0)) break;
    lessons++;
    for (const text of texts) {
      const chars = [...text];
      const spans = targets(chars, spot);
      let span = spans.next().value;
      let clean = true;
      for (const [index, char] of chars.entries()) {
        const target = span != null && index >= span[0];
        const key = press(char, index, target ? current : base);
        keys += key.wrong == null ? 1 : 2;
        if (keys > maxKeys) return { keys: maxKeys, lessons, closed: false };
        if (target && key.wrong != null) clean = false;
        if (span != null && index === span[1] - 1) {
          left = Math.max(0, left - (clean ? 1 : 0.5));
          const excess = left / repetitions;
          current = {
            slowdown: 1 + (initial.slowdown - 1) * excess,
            missRate:
              base.missRate + (initial.missRate - base.missRate) * excess,
          };
          if (current.slowdown === 1 && current.missRate === base.missRate) {
            return { keys, lessons, closed: true };
          }
          clean = true;
          span = spans.next().value;
        }
        if (keys === maxKeys) return { keys, lessons, closed: false };
      }
    }
  }
  return { keys, lessons, closed: false };
}
