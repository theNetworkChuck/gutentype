import { deepStrictEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import { type DayRecord } from "./contract.ts";
import {
  isDayRecord,
  isDayRecordBatch,
  mergeDayRecords,
} from "./day-records.ts";

const today = "2024-03-01";
const earlier = Object.freeze({
  date: "2024-02-28",
  goal: 30,
  minutes: 10,
  met: false,
});
const earned = Object.freeze({
  date: "2024-02-29",
  goal: 5,
  minutes: 5,
  met: true,
});
const later = Object.freeze({ ...earlier, date: today, minutes: 0.5 });

test("first sign-in takes the larger minutes once and retains a smaller day's win", () => {
  const local = Object.freeze([earned, earlier]);
  const other = { ...earlier, date: earned.date };
  const account = Object.freeze([later, other]);
  const merged = [earlier, { ...other, met: true }, later];
  deepStrictEqual(mergeDayRecords(local, account), merged);
  deepStrictEqual(mergeDayRecords(account, local), merged);
  deepStrictEqual(mergeDayRecords(merged, account), merged);
  deepStrictEqual(mergeDayRecords(local, merged), merged);
  deepStrictEqual(mergeDayRecords(merged, merged), merged);
});

test("merging agrees in both directions even when minutes tie and goals differ", () => {
  const a = [earned];
  const b = [{ ...earned, goal: 15, met: false }];
  const merged = mergeDayRecords(a, b);
  equal(merged.length, 1);
  equal(merged[0].met, true);
  deepStrictEqual(mergeDayRecords(b, a), merged);
  deepStrictEqual(mergeDayRecords(a, []), a);
  deepStrictEqual(mergeDayRecords([], []), []);
});

test("the server accepts both limits, fractional minutes, and a previously met day", () => {
  for (const day of [
    { ...earlier, minutes: 0, goal: 1 },
    { ...earned, minutes: 1440, goal: 120 },
    { ...earned, goal: 120 },
    later,
  ]) {
    equal(isDayRecord(day, today), true);
  }
  equal(isDayRecordBatch([earlier, earned, later], today), true);
  equal(isDayRecordBatch([], today), true);
});

test("reject malformed, impossible and future dates and fail closed on a bad cutoff", () => {
  for (const date of [
    "2023-02-29",
    "2024-02-30",
    "2024-13-01",
    "2024-02-00",
    "2024-3-1",
    "0000-01-01",
    "2024-03-02",
    "2024-02-29T00:00:00Z",
    "",
    null,
    0,
  ]) {
    equal(isDayRecord({ ...earlier, date }, today), false, String(date));
  }
  equal(isDayRecord(earlier, "invalid"), false);
});

test("reject out-of-bounds or mistyped fields and any extra stored field", () => {
  for (const minutes of [-0.01, 1440.01, 1441, Infinity, NaN, "12", null]) {
    equal(isDayRecord({ ...earlier, minutes }, today), false, String(minutes));
  }
  for (const goal of [-1, 0, 1.5, 121, NaN, Infinity, "1", null]) {
    equal(isDayRecord({ ...earlier, goal }, today), false, String(goal));
  }
  for (const value of [
    null,
    true,
    "today",
    [],
    {},
    { ...earlier, met: "false" },
    { ...earlier, met: 0 },
    { ...earlier, extra: "discard" },
    Object.create(earlier),
  ]) {
    equal(isDayRecord(value, today), false);
  }
});

test("a duplicate date or one invalid row rejects the entire submission", () => {
  const duplicate: DayRecord = { ...earlier, minutes: 1 };
  for (const invalid of [
    null,
    earlier,
    [earlier, earned, duplicate],
    [earlier, null],
    [earlier, { ...earned, goal: 0 }],
    [earlier, { ...later, minutes: 1441 }],
    [earlier, { ...later, date: "2024-03-02" }],
    Array(1),
  ]) {
    equal(isDayRecordBatch(invalid, today), false);
  }
});
