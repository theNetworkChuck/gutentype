/* ISC-195 (the sums) and ISC-186 (the bests): why the score moved, in whole points that add up. */
import { deepEqual, equal, ok } from "node:assert/strict";
import { test } from "node:test";
import {
  bests,
  finishedChapters,
  type History,
  historyOf,
  newBests,
  score,
  scoreJumps,
  scoreMoves,
  scoreOf,
  scoreOver,
  scoreStanding,
  scoreWindow,
  worthOf,
} from "@gutentype/engine";
import { coachSeed } from "@gutentype/tools/lib/seed.ts";
import { bible, madeRow } from "./coach-helpers.ts";

const now = new Date(2026, 11, 30, 18).getTime();
const minute = 60_000;

/** Verses at these speeds and accuracies, a minute apart. */
const made = (numbers: readonly (readonly [wpm: number, right: number])[]) =>
  historyOf(
    numbers.map(([wpm, right], i) =>
      madeRow(
        { pack: "bsb", book: "psalms", chapter: 1 + i, verse: 1 },
        now + i * minute,
        wpm,
        right,
      ),
    ),
    [],
    bible,
  );

const seeded = async (verses: number, seed?: number): Promise<History> => {
  const { read, records } = await coachSeed(verses, now, { seed });
  return historyOf(read, records, bible);
};

test("the last ten changes add up to what the score did, exactly, for every typist", async () => {
  for (const verses of [1, 9, 12, 99, 105, 530])
    for (const seed of [1, 2, 3]) {
      const moves = scoreMoves(await seeded(verses, seed));
      equal(moves.length, verses);
      const ten = moves.slice(-10);
      const before = moves.at(-11)?.score ?? moves[0].score;
      equal(
        ten.reduce((sum, { by }) => sum + by, 0),
        moves.at(-1)!.score - before,
      );
    }
});

test("after every verse the score is the one every page shows for that much typing", async () => {
  const history = await seeded(230);
  for (const { typing, score: after, out } of scoreMoves(history)) {
    const { index } = typing;
    equal(after, score(history.typings.slice(0, index + 1)).score);
    equal(out, history.typings[index - scoreWindow] ?? null);
  }
  equal(scoreMoves(history)[99].out, null);
  equal(scoreMoves(history)[100].out, history.typings[0]);
  equal(scoreMoves(history), scoreMoves(history), "worked out once");
});

test("a jump names its verse, its points and the verse that brought them back", () => {
  const speeds = Array.from(
    { length: 260 },
    () => [90, 98] as [number, number],
  );
  speeds[120] = [4, 100];
  speeds[200] = [15, 98];
  speeds[130] = [140, 98]; // A fast one moves it as much as some slow ones and takes nothing off.
  const history = made(speeds);
  const jumps = scoreJumps(history);
  deepEqual(
    jumps.map(({ move, back }) => [
      move.typing.index,
      back?.typing.index ?? null,
    ]),
    [
      [120, 220],
      [200, null],
    ],
  );
  const [{ move, back }] = jumps;
  const moves = scoreMoves(history);
  equal(move.by, moves[120].score - moves[119].score);
  ok(move.by < -5);
  equal(back!.out, move.typing);
  equal(back!.by, -move.by);
  equal(back!.typing.finishedAt, now + 220 * minute);
  equal(scoreJumps(history, 1).length, 1);
});

test("the stops are the jumps, not the first verses, where any verse moves the score far", () => {
  const swing = [90, 78, 101, 85, 95, 88, 104, 80, 92, 87];
  const speeds = Array.from(
    { length: 300 },
    (_, i) => [swing[(i * 7) % 10], 98] as [number, number],
  );
  for (const i of [57, 150, 260]) speeds[i] = [3, 98];
  const moves = scoreMoves(made(speeds));
  ok(
    moves.slice(1, 5).some(({ by }) => by < moves[260].by),
    "one moved more",
  );
  deepEqual(
    scoreJumps(made(speeds), 3)
      .map(({ move }) => move.typing.index)
      .sort((a, b) => a - b),
    [57, 150, 260],
  );
  const by = scoreJumps(made(speeds)).map(({ move }) => move.by);
  deepEqual(
    by,
    [...by].sort((a, b) => a - b),
    "the biggest first",
  );
});

test("the score stands against the end of the day typed before, within its range since the first 100", async () => {
  const history = await seeded(530);
  const moves = scoreMoves(history);
  const standing = scoreStanding(history)!;
  equal(standing.score, score(history.typings).score);
  equal(standing.verses, 100);
  // Thirty verses a day: the day before ended 30 verses ago.
  equal(standing.before!.score, moves.at(-31)!.score);
  equal(standing.before!.finishedAt, history.typings.at(-31)!.finishedAt);
  const settled = moves.slice(99).map(({ score }) => score);
  deepEqual(standing.range, {
    low: Math.min(...settled),
    high: Math.max(...settled),
  });
  const few = scoreStanding(await seeded(12))!;
  deepEqual([few.verses, few.before, few.range], [12, null, null]);
  equal(scoreStanding(made([])), null);
});

test("a verse without a record under a third of the usual speed is likely a stop, and one with a record is not", async () => {
  const history = made([
    [20, 98],
    [90, 98],
    [100, 98],
    [22, 98], // The usual is 70 before it.
    [30, 98],
  ]);
  deepEqual(
    scoreMoves(history).map(({ likelyStop }) => likelyStop),
    [false, false, false, true, false],
  );
  const { read, records } = await coachSeed(12, now);
  const slow = records.map((record, i) =>
    i === 11
      ? { ...record, keys: record.keys.map((key) => ({ ...key, ms: 4000 })) }
      : record,
  );
  equal(
    scoreMoves(historyOf(read, slow, bible)).some(
      ({ likelyStop }) => likelyStop,
    ),
    false,
  );
});

test("a chapter's part in the score: where it stood before and after, what came in and what it took the place of", async () => {
  const history = await seeded(530);
  const chapter = history.typings.slice(-52);
  const moves = scoreMoves(history);
  const span = scoreOver(history, [...chapter].reverse())!;
  equal(span.from, moves.at(-53)!.score);
  equal(span.to, moves.at(-1)!.score);
  equal(span.came.verses, 52);
  equal(span.left!.verses, 52);
  equal(span.left!.from, history.typings.at(-152)!.finishedAt);
  equal(scoreOver(history, []), null);
  const first = scoreOver(history, history.typings.slice(0, 40))!;
  deepEqual([first.from, first.left], [null, null]);
  // Longer than the window: it pushes out its own first verses, which it did not replace.
  equal(scoreOver(history, history.typings.slice(-176))!.left!.verses, 100);
});

test("what 100 verses at a level would add is the score they would make, less the score now", async () => {
  const history = await seeded(530);
  const level = { speed: 500, accuracy: 0.98 };
  const by = worthOf(history, level)!;
  equal(
    by,
    scoreOf(level.speed, level.accuracy) - score(history.typings).score!,
  );
  const more = historyOf(
    [
      ...history.typings.map((typing) => ({
        ...typing,
        ts: typing.finishedAt,
      })),
      ...Array.from({ length: 100 }, (_, i) =>
        madeRow(
          { pack: "bsb", book: "psalms", chapter: 1 + i, verse: 1 },
          now + (i + 1) * minute,
          100,
          98,
        ),
      ),
    ],
    [],
    bible,
  );
  equal(score(more.typings).score! - score(history.typings).score!, by);
  equal(worthOf(made([]), level), null);
});

test("the bests: the fastest verse, runs of 10 and 100, the fastest chapter, and the verses with no miss", () => {
  equal(bests(made([])), null);
  deepEqual(newBests(made([])), []);
  const numbers = Array.from(
    { length: 150 },
    (_, i) => [80, i % 3 === 0 ? 100 : 97] as [number, number],
  );
  numbers[5] = [130, 97];
  numbers[60] = [130, 97]; // As fast, later: no new best.
  numbers[140] = [131, 97];
  for (let i = 20; i < 30; i++) numbers[i] = [100, 100];
  const history = made(numbers);
  const { typings } = history;
  const best = bests(history)!;
  equal(best.verse, typings[140]);
  equal(best.ten!.first, typings[20]);
  equal(best.ten!.last, typings[29]);
  equal(Math.round(best.ten!.speed), 500);
  // Every run of 100 with verses 5, 20 to 29 and 60 in it is as fast; the first of them is the best.
  equal(best.hundred!.last.index - best.hundred!.first.index, 99);
  equal(best.clean.verses, numbers.filter(([, right]) => right === 100).length);
  equal(best.clean.longest, 11);
  equal(best.clean.last, typings[30]);
  deepEqual(newBests(history), [5, 140]);
  equal(best.chapter, null, "no chapter is finished with its first verse");
});

test("a person with a few verses has no run of ten or of a hundred", async () => {
  const few = bests(await seeded(1))!;
  deepEqual([few.ten, few.hundred, few.chapter], [null, null, null]);
  ok(bests(await seeded(12))!.ten);
  equal(bests(await seeded(99))!.hundred, null);
  const all = await seeded(530);
  const { hundred, chapter } = bests(all)!;
  const chapters = finishedChapters(all);
  equal(hundred!.last.index - hundred!.first.index, 99);
  equal(chapter!.speed, Math.max(...chapters.map(({ speed }) => speed)));
});
