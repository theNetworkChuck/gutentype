import { deepEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import { cappedGap, holdsStop, isStop, stopMs } from "./index.ts";

test("a stop is more than 5 seconds before a key, and 5 seconds exactly is not one", () => {
  equal(stopMs, 5000);
  deepEqual([0, 4999, 5000, 5001, 60_000].map(isStop), [
    false,
    false,
    false,
    true,
    true,
  ]);
});

test("a stop counts as 5 seconds, and every other gap as it was typed", () => {
  deepEqual(
    [0, 180, 5000, 5001, 60_000].map(cappedGap),
    [0, 180, 5000, 5000, 5000],
  );
});

test("a verse holds a stop only where a key was waited for", () => {
  const typed = (...times: number[]) =>
    times.map((ms) => ({ expected: "a", ms }));
  equal(holdsStop([]), false);
  equal(holdsStop(typed(0, 200, 5000)), false);
  equal(holdsStop(typed(0, 200, 5001, 200)), true);
  equal(holdsStop(typed(9000, 200)), false, "nothing is before the first key");
});
