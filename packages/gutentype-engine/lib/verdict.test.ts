import { equal } from "node:assert/strict";
import { test } from "node:test";
import { score, type ScoreRow, verdict } from "./index.ts";

const today = new Date(2025, 3, 2, 14).getTime();
const cutoff = new Date(2025, 2, 5).getTime();
const batch = (
  start: number,
  speed: number,
  count = 100,
  accuracy = 1,
): ScoreRow[] =>
  Array.from({ length: count }, (_, i) => ({
    finishedAt: start + i,
    touch: false,
    speed,
    accuracy,
  }));

test("the two 100-verse windows need 200 keyboard verses", () => {
  equal(verdict([], today).remaining, 200);
  const early = verdict(
    [
      ...batch(cutoff, 300, 199),
      ...batch(cutoff, 100).map((row) => ({ ...row, touch: true })),
    ],
    today,
  );
  equal(early.status, "early");
  equal(early.remaining, 1);
  equal(early.then, null);
  equal(early.now, null);
});

test("compare the most recent 100 before local midnight four weeks ago with the latest 100", () => {
  const history = [
    ...batch(cutoff - 200, 400),
    ...batch(cutoff - 100, 200, 100, 0.75),
    ...batch(cutoff, 450),
    ...batch(today - 100, 300),
  ].reverse();
  const result = verdict(history, today);
  equal(result.status, "better");
  equal(result.baseline, "four-weeks");
  equal(result.then?.speed, 200);
  equal(result.then?.accuracy, 0.75);
  equal(result.now?.speed, 300);
  equal(result.now?.accuracy, 1);
  equal(result.now?.score, score(history).score);
});

test("with only 99 before that day the first 100 are the baseline", () => {
  const result = verdict(
    [...batch(cutoff - 99, 350), ...batch(cutoff + 1, 300)],
    today,
  );
  equal(result.baseline, "first");
  equal(result.status, "slipping");
  equal(result.then?.speed, 350);
  equal(result.remaining, 0);
});

test("exactly three percent either way stays flat, including zero against zero", () => {
  for (const [speed, status] of [
    [206, "flat"],
    [194, "flat"],
    [207, "better"],
    [193, "slipping"],
  ] as const) {
    equal(
      verdict([...batch(cutoff, 200), ...batch(today - 100, speed)], today)
        .status,
      status,
    );
  }
  equal(verdict(batch(cutoff, 0, 200), today).status, "flat");
  equal(
    verdict([...batch(cutoff, 0), ...batch(today - 100, 100)], today).status,
    "better",
  );
  equal(
    verdict(
      [...batch(cutoff, 200), ...batch(today - 100, 205, 100, 0.9)],
      today,
    ).status,
    "slipping",
  );
});

test("ISC-160: no verse is in both windows, however many of the latest are from before that day", () => {
  // The first of the latest 100 is the last one before the cutoff.
  const shared = verdict(
    [
      ...batch(cutoff - 101, 200),
      ...batch(cutoff - 1, 900, 1),
      ...batch(cutoff, 200, 99),
    ],
    today,
  );
  equal(shared.baseline, "four-weeks");
  equal(shared.then?.speed, 200);
  equal(shared.now?.speed, 207);

  // Nothing typed for four weeks: still the 100 before the latest 100.
  const away = verdict(
    [...batch(cutoff - 200, 200), ...batch(cutoff - 100, 300)],
    today,
  );
  equal(away.then?.speed, 200);
  equal(away.status, "better");
});
