import { Pack } from "@gutentype/content";
import {
  type FinishedChapter,
  type History,
  historyOf,
  type HistoryOptions,
  type HistoryView,
  typeHistory,
  type VerseFacts,
} from "@gutentype/engine";
import { type ScriptureLesson } from "@gutentype/lesson";
import { type Coach } from "./coach.ts";

/* What the coach's rows are handed, for tests: a seeded typist in Acts, on a Wednesday. */

export const now = new Date(2026, 11, 30, 12).getTime();
export const day = 86_400_000;

const text =
  "Now a made-up line of plain words, long enough to type and to miss a key in.";
const facts: VerseFacts = { versesIn: () => 40, textOf: () => text };

/** So many verses of Acts, 40 to a chapter, the latest `records` of them with their keystrokes. */
export function typedVerses(
  count: number,
  records = count,
  options: Partial<HistoryOptions> = {},
): History {
  const typed = typeHistory(
    Array.from({ length: count }, (_, i) => ({
      pack: "bsb",
      book: "acts",
      chapter: Math.floor(i / 40) + 1,
      verse: (i % 40) + 1,
      text,
    })),
    { until: now, seed: 5, ...options },
  );
  const rows = historyOf([], typed, facts).typings.map((typing) => ({
    ...typing,
    ts: typing.finishedAt,
  }));
  return historyOf(rows, records > 0 ? typed.slice(-records) : [], facts);
}

export function coachOf(
  history: History,
  view: Partial<HistoryView> = {},
): Coach {
  const { typings } = history;
  const corpus = {
    pack: Pack.BSB,
    blocklist: new Set<string>(),
    divineNames: new Set<string>(),
  };
  return {
    records: typings.flatMap(({ record }) => record ?? []),
    view: {
      history,
      rows: typings.map((typing) => ({ ...typing, ts: typing.finishedAt })),
      owner: null,
      pending: false,
      complete: true,
      failed: false,
      ...view,
    },
    lesson: { corpus } as unknown as ScriptureLesson, // The rows read nothing else of it.
    today: now,
    score: { state: "pending" }, // Neither row shows it.
  };
}

/** A finished chapter of Acts at a speed in words a minute and an accuracy in percent. */
export const chapterAt = (
  chapter: number,
  wordsAMinute: number,
  percent: number,
): FinishedChapter => ({
  pack: "bsb",
  book: "acts",
  chapter,
  typings: [],
  finishedAt: now,
  end: 0,
  speed: wordsAMinute * 5,
  accuracy: percent / 100,
  missed: null,
});
