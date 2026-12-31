/* ISC-202: one goal a week, on one lever, the same in every browser of an account. */
import { deepEqual, equal, ok } from "node:assert/strict";
import { test } from "node:test";
import {
  finishedChapters,
  goalAccuracy,
  goalProgress,
  historyOf,
  type HistoryRow,
  meets,
  score,
  scoreOf,
  type VerseLocation,
  waysToType,
  type WeekGoal,
  weekGoal,
  weekOf,
} from "@gutentype/engine";
import { coachSeed } from "@gutentype/tools/lib/seed.ts";
import { bible, chapterOf, latestRows, madeRow } from "./coach-helpers.ts";

const at = (date: number, hour = 9, minute = 0) =>
  new Date(2026, 11, date, hour, minute).getTime();
const monday = at(28, 0);
const wednesday = at(30, 18);

/** A chapter typed from a moment on, a verse a minute, its last verse included or not. */
const typed = (
  verses: readonly VerseLocation[],
  from: number,
  wpm: number,
  right: number,
): HistoryRow[] =>
  verses.map((verse, i) => madeRow(verse, from + i * 60_000, wpm, right));

/** Short chapters, one a day up to the Sunday before the week. */
const month = (
  numbers: readonly (readonly [wpm: number, right: number])[],
  last = 27,
) =>
  numbers.flatMap(([wpm, right], i) =>
    typed(
      chapterOf(
        "psalms",
        [1, 3, 4, 8, 15, 23, 100, 110, 114, 117, 120, 121][i],
      ),
      at(last - numbers.length + 1 + i),
      wpm,
      right,
    ),
  );

const reached = (rows: readonly HistoryRow[], { mark }: WeekGoal) =>
  finishedChapters(historyOf(rows, [], bible))
    .filter(({ finishedAt }) => finishedAt < monday)
    .slice(-12)
    .filter((chapter) => meets(mark, chapter)).length;

test("the mark is one the typist reached in 2 to 4 of the last 12 chapters, on the lever their accuracy asks for", async () => {
  for (let seed = 1; seed <= 20; seed++) {
    const slips = await coachSeed(1200, wednesday, {
      ...{ seed, missRate: 0.0205, perDay: 60 },
    });
    const right = weekGoal(slips.read, bible, wednesday);
    const steady = await coachSeed(1200, wednesday, {
      ...{ seed, missRate: 0.01, perDay: 60 },
    });
    const speed = weekGoal(steady.read, bible, wednesday);
    equal(speed.mark.lever, "speed");
    for (const [{ read }, goal] of [
      [slips, right],
      [steady, speed],
    ] as const) {
      const times = reached(read, goal);
      const said = `seed ${seed}, ${goal.mark.lever} ${goal.mark.at}: ${times}`;
      // Never under 98%, also for a person who gets there less often.
      const lowest =
        goal.mark.lever === "accuracy" && goal.mark.at === goalAccuracy;
      ok(times <= 4 && (times >= 2 || lowest), said);
      if (goal.mark.lever === "accuracy")
        ok(goal.mark.at >= goalAccuracy, said);
      equal(goal.week, "2026-12-28");
      equal(goal.mark.above, false);
      equal(goal.chapters, 2);
    }
  }
});

test("the lever is accuracy under 98% as a page shows it, and speed from there on", () => {
  const twelve = (right: number) =>
    month(Array.from({ length: 12 }, (_, i) => [80 + i, right] as const));
  const lever = (right: number) =>
    weekGoal(twelve(right), bible, wednesday).mark.lever;
  equal(lever(97.9), "accuracy");
  equal(lever(97.96), "speed");
  equal(lever(98), "speed");
  // 91, 90 and 89 are the quarter of 80 to 91.
  equal(weekGoal(twelve(99), bible, wednesday).mark.at, 5 * 89);
  equal(weekGoal(twelve(90), bible, wednesday).mark.at, goalAccuracy);
});

test("a mark between two half percents that a quarter reach neither of is the level itself", () => {
  const right = [98.7, 98.2, 98.2, 98.1, 98, 98, 98, 98, 97, 97, 97, 97];
  const rows = [
    ...month(right.map((n) => [80, n] as const)),
    // Enough misses since then that the lever is accuracy.
    ...typed(chapterOf("acts", 13).slice(1), at(27, 12), 80, 97),
  ];
  const goal = weekGoal(rows, bible, wednesday);
  deepEqual(goal.mark, { lever: "accuracy", at: 0.982, above: false });
  equal(reached(rows, goal), 3);
});

test("a mark that rounding would put out of reach takes the step below", () => {
  const wpm = [92.6, 92.6, 92.6, 80, 80, 80, 80, 80, 80, 80, 80, 80];
  const rows = month(wpm.map((n) => [n, 99] as const));
  const goal = weekGoal(rows, bible, wednesday);
  equal(goal.mark.at, 5 * 92);
  equal(reached(rows, goal), 3);
});

test("the goal does not move inside its week, whatever is typed in it, and is another the week after", () => {
  const before = month(
    Array.from({ length: 12 }, (_, i) => [80 + i, 99] as const),
  );
  const first = weekGoal(before, bible, monday);
  const more = [
    ...before,
    ...typed(chapterOf("acts", 13), monday, 150, 90),
    ...typed(chapterOf("psalms", 134), at(30), 150, 90),
    ...typed(chapterOf("psalms", 131), at(30, 10), 150, 90),
  ];
  for (const now of [monday, wednesday, new Date(2027, 0, 3, 23, 59).getTime()])
    deepEqual(weekGoal(more, bible, now), first);
  const next = weekGoal(more, bible, new Date(2027, 0, 4).getTime());
  equal(next.week, "2027-01-04");
  equal(next.mark.lever, "accuracy");
});

test("two browsers of one account have the same goal and the same week, one of them with rows only", async () => {
  const { read, records } = await coachSeed(1200, wednesday, { perDay: 60 });
  const goal = weekGoal(read, bible, wednesday);
  // The other one's rows came from the account, in another order.
  deepEqual(weekGoal([...read].reverse(), bible, wednesday), goal);
  const seen = [records, []].map((keys) => {
    const { week, met, done, finished } = goalProgress(
      historyOf(read, keys, bible),
      goal,
    );
    return {
      ...{ met, done, finished },
      week: week.map(({ chapter, met }) => [chapter.chapter, met]),
    };
  });
  deepEqual(seen[0], seen[1]);
  ok(seen[0].week.length > 0);
});

const goal: WeekGoal = {
  week: "2026-12-28",
  mark: { lever: "accuracy", at: 0.98, above: false },
  chapters: 2,
};

test("a chapter counts when its last verse and more than half of its verses were typed in the week", () => {
  const verses = chapterOf("psalms", 100); // Five verses.
  const across = (inside: number) => [
    ...typed(verses.slice(0, 5 - inside), at(20), 80, 99),
    ...typed(verses.slice(5 - inside), at(29), 80, 99),
  ];
  const counted = (rows: readonly HistoryRow[]) =>
    goalProgress(historyOf(rows, [], bible), goal).week.length;
  equal(counted(across(5)), 1);
  equal(counted(across(3)), 1);
  equal(counted(across(2)), 0);
  equal(counted(typed(verses, at(27, 23, 50), 80, 99)), 0, "done on Sunday");
  equal(counted(typed(verses, new Date(2027, 0, 4).getTime(), 80, 99)), 0);
  equal(counted(typed(verses.slice(1), at(29), 80, 99)), 0, "not finished");
});

test("one old verse typed again does not count its chapter, and the whole chapter typed again does", () => {
  const verses = chapterOf("psalms", 100);
  const old = typed(verses, at(10), 80, 90);
  const progress = (again: readonly HistoryRow[]) => {
    const all = [...old, ...again];
    // Every typing known, and only the latest row of each verse.
    const [known, rowsOnly] = [all, latestRows(all)].map((rows) =>
      goalProgress(historyOf(rows, [], bible), goal),
    );
    deepEqual(
      known.week.map(({ met }) => met),
      rowsOnly.week.map(({ met }) => met),
    );
    return known;
  };
  equal(progress(typed(verses.slice(0, 1), at(29), 80, 100)).week.length, 0);
  const { week, met, ever, finished } = progress(typed(verses, at(29), 80, 99));
  equal(week.length, 1);
  equal(week[0].met, true);
  ok(Math.abs(week[0].chapter.accuracy - 0.99) < 1e-12);
  deepEqual([met, ever.length, finished], [1, 1, 1]);
});

test("the week says which chapters made it, and how often it was done before, as the page shows the numbers", () => {
  const rows = [
    ...typed(chapterOf("psalms", 1), at(10), 80, 99),
    ...typed(chapterOf("psalms", 3), at(11), 80, 97),
    ...typed(chapterOf("psalms", 117), at(28, 9), 80, 97.96),
    ...typed(chapterOf("psalms", 133), at(28, 10), 80, 97.94),
    ...typed(chapterOf("psalms", 134), at(29), 80, 98),
  ];
  const progress = goalProgress(historyOf(rows, [], bible), goal);
  deepEqual(
    progress.week.map(({ chapter, met }) => [chapter.chapter, met]),
    [
      [117, true],
      [133, false],
      [134, true],
    ],
  );
  deepEqual([progress.met, progress.done, progress.finished], [2, true, 5]);
  deepEqual(
    progress.ever.map(({ chapter }) => chapter),
    [1, 117, 134],
  );
  deepEqual(goalProgress(historyOf([], [], bible), goal), {
    ...{ week: [], met: 0, done: false, ever: [], finished: 0 },
  });
});

test("under four finished chapters the goal is one chapter, and so it is under two a week over four weeks", () => {
  const chapters = (n: number) =>
    weekGoal(
      month(Array.from({ length: n }, () => [80, 97] as const)),
      bible,
      wednesday,
    ).chapters;
  deepEqual([0, 1, 3, 7, 8, 12].map(chapters), [1, 1, 1, 1, 2, 2]);
  // Twelve, of which the four weeks before this one hold seven.
  const old = month(
    Array.from({ length: 12 }, () => [80, 97] as const),
    6,
  );
  equal(weekGoal(old, bible, wednesday).chapters, 1);

  deepEqual(weekGoal([], bible, wednesday), {
    week: weekOf(wednesday),
    mark: { lever: "accuracy", at: goalAccuracy, above: false },
    chapters: 1,
  });
  // Verses and no chapter yet: a speed they have.
  const some = typed(chapterOf("acts", 13).slice(0, 12), at(20), 83.4, 99);
  deepEqual(weekGoal(some, bible, wednesday).mark, {
    ...{ lever: "speed", at: 5 * 83, above: false },
  });
});

test("ISC-203: two ways to type the next chapter, each with its worth, the goal's lever suggested", async () => {
  const { read, records } = await coachSeed(530, wednesday);
  const history = historyOf(read, records, bible);
  const ways = waysToType(history, goal);
  const usual = score(history.typings);
  const fastest = Math.max(
    ...finishedChapters(history).map(({ speed }) => speed),
  );
  deepEqual(ways.accuracy.mark, goal.mark);
  deepEqual(ways.speed.mark, { lever: "speed", at: fastest, above: true });
  equal(ways.accuracy.worth, scoreOf(usual.speed!, 0.98) - usual.score!);
  equal(ways.speed.worth, scoreOf(fastest, usual.accuracy!) - usual.score!);
  equal(ways.suggested, "accuracy");
  const fast: WeekGoal = {
    ...goal,
    mark: { lever: "speed", at: 450, above: false },
  };
  const other = waysToType(history, fast);
  equal(other.suggested, "speed");
  equal(other.accuracy.mark.at, goalAccuracy);
  // No finished chapter to beat yet.
  const few = historyOf(read.slice(-12), [], bible);
  const { speed } = waysToType(few, goal);
  ok(Math.abs(speed.mark.at / score(few.typings).speed! - 1.03) < 1e-9);
  equal(waysToType(historyOf([], [], bible), goal).speed.worth, null);
});
