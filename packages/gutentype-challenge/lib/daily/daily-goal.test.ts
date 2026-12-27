import { deepStrictEqual, equal, throws } from "node:assert/strict";
import { test } from "node:test";
import { createReadTimer, dailyGoal, updateDay } from "./daily-goal.ts";

const today = "2024-02-29";
const minute = 60_000;

test("ten minutes of Learn and twenty of Read fill one thirty-minute goal", () => {
  const lesson = { time: 10 * minute };
  let day = updateDay(undefined, today, 30, lesson.time)!;
  deepStrictEqual(dailyGoal([day], 30, today), {
    goal: 30,
    minutes: 10,
    value: 1 / 3,
    met: false,
  });

  for (let verse = 0; verse < 20; verse++) {
    const gap = createReadTimer();
    for (let key = 0; key <= 60; key++) {
      equal(day.met, false);
      day = updateDay(day, today, 30, gap(verse * 90_000 + key * 1000))!;
    }
  }
  deepStrictEqual(day, { date: today, minutes: 30, goal: 30, met: true });
  deepStrictEqual(dailyGoal([day], 30, today), {
    goal: 30,
    minutes: 30,
    value: 1,
    met: true,
  });
  const extra = updateDay(day, today, 30, minute)!;
  equal(extra.minutes, 31);
  equal(dailyGoal([extra], 30, today).value, 1);
});

test("only consecutive keys of one attempt count, each gap at most ten seconds", () => {
  const gap = createReadTimer();
  equal(gap(0), 0);
  equal(gap(750), 750);
  equal(gap(750 + 40 * minute), 10_000);
  equal(gap(1000 + 40 * minute), 250);
  equal(gap(11_000 + 40 * minute), 10_000);
  const retry = createReadTimer();
  equal(retry(90 * minute), 0);
  equal(retry(90 * minute + 250), 250);
});

test("duplicate, out-of-order and invalid timestamps cannot add time twice", () => {
  const gap = createReadTimer();
  deepStrictEqual(
    [NaN, -10, 100, 120, 120, 110, Infinity, 130].map(gap),
    [0, 0, 0, 20, 0, 0, 0, 10],
  );
});

test("fractional gaps reach the exact boundary without rounding up early", () => {
  let day = updateDay(undefined, today, 1, minute - 100)!;
  for (let key = 0; key < 1000; key++) {
    equal(day.met, false);
    day = updateDay(day, today, 1, 0.1)!;
  }
  equal(day.minutes, 1);
  equal(day.met, true);
});

test("no time means no empty day, yesterday never fills today's bar", () => {
  equal(updateDay(undefined, today, 30, 0), null);
  const yesterday = Object.freeze(
    updateDay(undefined, "2024-02-28", 30, 30 * minute)!,
  );
  equal(updateDay(yesterday, today, 5, 0), null);
  deepStrictEqual(dailyGoal([yesterday], 30, today), {
    goal: 30,
    minutes: 0,
    value: 0,
    met: false,
  });
  deepStrictEqual(updateDay(yesterday, today, 30, minute), {
    date: today,
    goal: 30,
    minutes: 1,
    met: false,
  });
});

test("lowering the goal meets today immediately, an earned day stays met", () => {
  const short = Object.freeze(updateDay(undefined, today, 30, 12 * minute)!);
  equal(dailyGoal([short], 10, today).met, true);
  const earned = updateDay(short, today, 10, 0)!;
  deepStrictEqual(earned, { date: today, goal: 10, minutes: 12, met: true });
  equal(updateDay(earned, today, 60, 0)!.met, true);
  equal(short.met, false);
  equal(short.goal, 30);
});

test("zero disables the goal while keeping actual typing time", () => {
  const off = updateDay(undefined, today, 0, 15 * minute)!;
  deepStrictEqual(off, { date: today, goal: 0, minutes: 15, met: false });
  deepStrictEqual(dailyGoal([off], 0, today), {
    goal: 0,
    minutes: 15,
    value: 0,
    met: false,
  });
  deepStrictEqual(updateDay(off, today, 15, 0), off);
  deepStrictEqual(updateDay(off, today, 15, minute), {
    date: today,
    goal: 15,
    minutes: 1,
    met: false,
  });
  const win = updateDay(undefined, today, 15, 15 * minute)!;
  deepStrictEqual(updateDay(win, today, 0, minute), win);
});

test("the accumulator stays within one day and refuses invalid inputs", () => {
  const full = updateDay(undefined, today, 120, 1440 * minute)!;
  equal(updateDay(full, today, 120, minute)!.minutes, 1440);
  for (const ms of [-1, NaN, Infinity]) {
    throws(() => updateDay(full, today, 30, ms), RangeError);
  }
  for (const goal of [-1, NaN, 0.5, 121]) {
    throws(() => updateDay(full, today, goal, 0), RangeError);
  }
});

test("a seven-minute win cannot become a sixty-minute win", () => {
  const day = updateDay(undefined, today, 7, 7 * minute)!;
  const expected = { goal: 7, minutes: 7, value: 1, met: true };
  deepStrictEqual(dailyGoal([day], 60, today), expected);
  deepStrictEqual(dailyGoal([day], 5, today), expected);
  deepStrictEqual(updateDay(day, today, 60, 0), day);
  deepStrictEqual(updateDay(day, today, 60, minute), { ...day, minutes: 8 });
  equal(dailyGoal([day], 0, today).met, false);
});
