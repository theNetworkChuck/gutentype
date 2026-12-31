import { loadBook, Pack } from "@gutentype/content";
import {
  type Bests,
  type Change,
  type Comparison,
  type Doing,
  type FinishedChapter,
  type History,
  historyOf,
  type HistoryOptions,
  type Pair,
  type Stretch,
  type Trend,
  typeHistory,
  type Typing,
  verseNumbers,
} from "@gutentype/engine";

/*
 * A made-up person's typing, and what is true of it, worked out here the long way: each number from the verses it is
 * about and nothing shared with the engine. The pages are tested on these numbers in the contract's own types.
 */

/** The end of a day in the middle of a week, by the browser's own clock. */
export const now = new Date(2026, 11, 30, 18, 0).getTime();

const day = 86_400_000;

/** The latest so many verses up to the end of Acts 13, thirty a day. A few are the first of that chapter. */
export async function typedHistory(
  count: number,
  {
    withRecords = count,
    until = now,
    change = (typing: Pair, index: number): Pair => (void index, typing),
    lately,
  }: {
    readonly withRecords?: number;
    readonly until?: number;
    /** Plants other numbers, for a verse without a record. */
    readonly change?: (typing: Pair, index: number) => Pair;
    /** The latest `verses` of them typed in another way, from the day after the others. */
    readonly lately?: Partial<HistoryOptions> & { readonly verses: number };
  } = {},
): Promise<History> {
  const texts = new Map<string, string>();
  const verses = [];
  for (const id of ["john", "acts"]) {
    const { chapters } = await loadBook(Pack.BSB, id);
    for (const [c, chapter] of chapters.entries()) {
      for (const [v, text] of chapter.entries()) {
        if (text === "" || (id === "acts" && c > 12)) continue;
        const place = { pack: "bsb", book: id, chapter: c + 1, verse: v + 1 };
        texts.set(`${id} ${c + 1}:${v + 1}`, text);
        verses.push({ ...place, text });
      }
    }
  }
  const in13 = verses.findIndex((v) => v.book === "acts" && v.chapter === 13);
  const picked =
    count < verses.length - in13
      ? verses.slice(in13, in13 + count)
      : verses.slice(-count);
  const split = count - (lately?.verses ?? 0);
  const after = typeHistory(picked.slice(split), { ...lately, until });
  const records = [
    ...typeHistory(picked.slice(0, split), {
      until: after.length > 0 ? after[0].finishedAt - day : until,
    }),
    ...after,
  ];
  const rows = records.map((record, i) => ({
    ...{ pack: record.pack, book: record.book },
    ...{ chapter: record.chapter, verse: record.verse, ts: record.finishedAt },
    ...change(verseNumbers(record), i),
  }));
  return historyOf(rows, withRecords > 0 ? records.slice(-withRecords) : [], {
    versesIn: ({ pack, book, chapter }) => {
      const bible = Pack.ALL.get(pack);
      const all = bible.book(book)?.chapters[chapter - 1] ?? 0;
      return Array.from({ length: all }, (_, v) => v + 1).filter(
        (verse) => !bible.isOmitted(book, chapter, verse),
      ).length;
    },
    textOf: ({ book, chapter, verse }) =>
      texts.get(`${book} ${chapter}:${verse}`) ?? null,
  });
}

const mean = (values: readonly number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

const dateOf = (at: number) => new Date(at).toDateString();

export function trueStretch(typings: readonly Typing[]): Stretch {
  const missed = typings.map((typing) => typing.missed);
  return {
    speed: mean(typings.map((typing) => typing.speed)),
    accuracy: mean(typings.map((typing) => typing.accuracy)),
    verses: typings.length,
    days: new Set(typings.map((typing) => dateOf(typing.finishedAt))).size,
    missed: missed.includes(null) ? null : mean(missed as number[]),
    from: typings[0].finishedAt,
    to: typings.at(-1)!.finishedAt,
  };
}

function trueChange(now: readonly number[], before: readonly number[]): Change {
  const error = (values: readonly number[]) =>
    mean(values.map((value) => (value - mean(values)) ** 2)) / values.length;
  const by = mean(now) - mean(before);
  const least = 2.5 * Math.sqrt(error(now) + error(before));
  return {
    by,
    least,
    way: Math.abs(by) <= least ? "same" : by > 0 ? "up" : "down",
  };
}

export function trueComparison(
  now: readonly Typing[],
  before: readonly Typing[],
): Comparison | null {
  if (now.length === 0 || before.length === 0) return null;
  const change = (of: "speed" | "accuracy") =>
    trueChange(
      now.map((typing) => typing[of]),
      before.map((typing) => typing[of]),
    );
  return {
    now: trueStretch(now),
    before: trueStretch(before),
    speed: change("speed"),
    accuracy: change("accuracy"),
  };
}

export function trueTrend({ typings }: History): Trend {
  const all = trueStretch(typings);
  const latest = Math.min(100, Math.floor(typings.length / 2));
  if (latest === 0) return { status: "started", all, now: all, compared: null };
  const compared = trueComparison(
    typings.slice(-latest),
    typings.slice(0, -latest),
  )!;
  const { speed, accuracy } = compared;
  const status = (
    {
      "same same": "flat",
      "same up": "better",
      "up same": "better",
      "up up": "better",
      "same down": "slipping",
      "down same": "slipping",
      "down down": "slipping",
      "up down": "faster-more-misses",
      "down up": "slower-fewer-misses",
    } as const
  )[`${speed.way} ${accuracy.way}` as const];
  return { status, all, now: compared.now, compared };
}

export function trueDoing({ typings }: History, at = now): Doing {
  const last = typings.at(-1)!.finishedAt;
  const weekStart = new Date(last - 6 * day).setHours(0, 0, 0, 0);
  const inDay = (typing: Typing) => dateOf(typing.finishedAt) === dateOf(last);
  const inWeek = (typing: Typing) => typing.finishedAt >= weekStart;
  const today = typings.filter(inDay);
  const before = typings.filter((typing) => !inDay(typing));
  const week = typings.filter(inWeek);
  return {
    today: trueStretch(today),
    isToday: dateOf(last) === dateOf(at),
    todayAgainst: trueComparison(today, before),
    week: trueStretch(week),
    weekAgainst: trueComparison(
      week,
      typings.filter((typing) => !inWeek(typing)),
    ),
    usual: trueStretch(before.length > 0 ? before : today),
  };
}

export const trueRolling = (
  { typings }: History,
  size: number,
): readonly Pair[] =>
  typings.map((_, i) =>
    trueStretch(typings.slice(Math.max(0, i + 1 - size), i + 1)),
  );

export const trueNewBests = ({ typings }: History): readonly number[] =>
  typings.flatMap(({ speed }, i) =>
    i > 0 && typings.slice(0, i).every((before) => before.speed < speed)
      ? [i]
      : [],
  );

/** Each chapter once, at the verse that first made it whole. */
export function trueChapters({
  typings,
  facts,
}: History): readonly FinishedChapter[] {
  const done: FinishedChapter[] = [];
  const held = new Map<string, Map<number, Typing>>();
  for (const typing of typings) {
    const { pack, book, chapter, verse } = typing;
    const key = `${pack} ${book} ${chapter}`;
    const verses = held.get(key) ?? new Map<number, Typing>();
    held.set(key, verses);
    const was = verses.size;
    verses.set(verse, typing);
    const all = facts.versesIn({ pack, book, chapter });
    if (was === all || verses.size < all) continue;
    const those = [...verses.values()].sort((a, b) => a.verse - b.verse);
    const { speed, accuracy, missed } = trueStretch(those);
    done.push({
      ...{ pack, book, chapter, typings: those, speed, accuracy },
      finishedAt: typing.finishedAt,
      end: typing.index,
      missed: missed == null ? null : Math.round(missed * all),
    });
  }
  return done;
}

export function trueBests(history: History): Bests {
  const { typings } = history;
  const fastest = <T extends Pick<Pair, "speed">>(from: readonly T[]) =>
    from.reduce((best, next) => (next.speed > best.speed ? next : best));
  const run = (size: number) => {
    if (typings.length < size) return null;
    return fastest(
      typings.slice(size - 1).map((last, i) => {
        const verses = typings.slice(i, i + size);
        return { speed: trueStretch(verses).speed, first: verses[0], last };
      }),
    );
  };
  let longest = 0;
  let last: Typing | null = null;
  let clean = 0;
  for (const typing of typings) {
    clean = typing.missed === 0 ? clean + 1 : 0;
    if (clean > longest) [longest, last] = [clean, typing];
  }
  const chapters = trueChapters(history);
  return {
    verse: fastest(typings),
    ten: run(10),
    hundred: run(100),
    chapter: chapters.length > 0 ? fastest(chapters) : null,
    clean: {
      verses: typings.filter(({ missed }) => missed === 0).length,
      longest,
      last,
    },
  };
}
