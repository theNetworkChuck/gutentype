import { deepStrictEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import { type DayRecord } from "./contract.ts";
import { localDate } from "./dates.ts";
import { streak } from "./streak.ts";

const day = (date: string, met = true): DayRecord => ({
  date,
  minutes: met ? 30 : 10,
  goal: 30,
  met,
});

test("short today keeps yesterday's run until midnight, extra time cannot repair a miss", () => {
  const days = [day("2023-12-30"), day("2023-12-31"), day("2024-01-01", false)];
  deepStrictEqual(streak(days, 30, "2024-01-01"), {
    current: 2,
    longest: 2,
    total: 2,
  });
  deepStrictEqual(streak(days, 30, "2024-01-02"), {
    current: 0,
    longest: 2,
    total: 2,
  });
  days.push({ ...day("2024-01-02"), minutes: 300 });
  deepStrictEqual(streak(days, 30, "2024-01-02"), {
    current: 1,
    longest: 2,
    total: 3,
  });
});

test("a new goal can meet today without turning yesterday's short day into a win", () => {
  const days = Object.freeze([
    Object.freeze(day("2024-02-27")),
    Object.freeze(day("2024-02-28", false)),
    Object.freeze(day("2024-02-29", false)),
  ]);
  deepStrictEqual(streak(days, 5, "2024-02-29"), {
    current: 1,
    longest: 1,
    total: 2,
  });
  deepStrictEqual(streak(days, 30, "2024-02-29"), {
    current: 0,
    longest: 1,
    total: 1,
  });
  deepStrictEqual(streak(days, 0, "2024-02-29"), {
    current: 0,
    longest: 0,
    total: 0,
  });
});

test("changing zones changes today, never the dates already earned", () => {
  const instant = new Date("2024-01-01T10:30:00Z");
  const days = ["2023-12-31", "2024-01-01", "2024-01-02"].map((date) =>
    day(date),
  );
  const west = localDate(instant, "Pacific/Pago_Pago");
  const east = localDate(instant, "Pacific/Kiritimati");
  equal(west, "2023-12-31");
  equal(east, "2024-01-02");
  deepStrictEqual(streak(days, 60, east), { current: 3, longest: 3, total: 3 });
  deepStrictEqual(streak(days, 60, west), { current: 2, longest: 2, total: 2 });
  deepStrictEqual(streak([...days, ...days], 60, east), {
    current: 3,
    longest: 3,
    total: 3,
  });
});

test("local midnight and the repeated hour follow the calendar", () => {
  equal(localDate(new Date(2024, 1, 29, 23, 59, 59, 999)), "2024-02-29");
  equal(localDate(new Date(2024, 2, 1)), "2024-03-01");
  const chicago = (instant: string) =>
    localDate(new Date(instant), "America/Chicago");
  equal(chicago("2024-03-11T04:59:59.999Z"), "2024-03-10");
  equal(chicago("2024-03-11T05:00:00Z"), "2024-03-11");
  equal(chicago("2024-11-03T06:30:00Z"), "2024-11-03");
  equal(chicago("2024-11-03T07:30:00Z"), "2024-11-03");
  equal(chicago("2024-11-04T05:59:59.999Z"), "2024-11-03");
  equal(chicago("2024-11-04T06:00:00Z"), "2024-11-04");
  const last = [day("2024-11-02")];
  equal(streak(last, 30, chicago("2024-11-04T05:59:59.999Z")).current, 1);
  equal(streak(last, 30, chicago("2024-11-04T06:00:00Z")).current, 0);
});

test("every seven-day history of absent, short or met days across local midnights", () => {
  // Each instant is local midnight, including the end of a 23-hour and a 25-hour day.
  for (const [zone, instant, end] of [
    ["America/Chicago", "2024-03-11T05:00:00Z", "2024-03-11"],
    ["America/Chicago", "2024-11-04T06:00:00Z", "2024-11-04"],
    ["Europe/Berlin", "2024-03-31T22:00:00Z", "2024-04-01"],
    ["Asia/Kathmandu", "2024-02-29T18:15:00Z", "2024-03-01"],
    ["Pacific/Kiritimati", "2023-12-31T10:00:00Z", "2024-01-01"],
    ["Pacific/Honolulu", "2024-01-01T10:00:00Z", "2024-01-01"],
  ]) {
    const today = localDate(new Date(instant), zone);
    equal(today, end);
    const dates = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(end);
      d.setUTCDate(d.getUTCDate() - 6 + i);
      return d.toISOString().slice(0, 10);
    });
    for (let n = 0; n < 3 ** dates.length; n++) {
      // 0 absent, 1 short, 2 met. Derive the expected runs directly from the digits.
      const pattern = n.toString(3).padStart(dates.length, "0");
      const rows = dates.flatMap((date, i) =>
        pattern[i] === "0" ? [] : [day(date, pattern[i] === "2")],
      );
      const runs = pattern.split(/[01]/).map((s) => s.length);
      const current = pattern.replace(/[01]$/, "").match(/2*$/)![0].length;
      deepStrictEqual(
        streak(rows.reverse(), 30, today),
        {
          current,
          longest: Math.max(...runs),
          total: runs.reduce((sum, length) => sum + length, 0),
        },
        `${zone} ${end} ${pattern}`,
      );
    }
  }
});
test("flying west retains one day ahead and ignores later dates", () => {
  const days = ["10", "11", "12", "13", "14"].map((d) => day("2026-05-" + d));
  deepStrictEqual(streak(days, 30, "2026-05-11"), {
    current: 3,
    longest: 3,
    total: 3,
  });
  deepStrictEqual(streak(days, 30, "2026-05-12"), {
    current: 4,
    longest: 4,
    total: 4,
  });
  const gap = [days[2], days[0], day("2026-05-09")];
  deepStrictEqual(streak(gap, 30, "2026-05-11"), {
    current: 1,
    longest: 2,
    total: 3,
  });
  deepStrictEqual(streak(gap.reverse(), 30, "2026-05-11"), {
    current: 1,
    longest: 2,
    total: 3,
  });
});

test("a malformed zero-goal win never extends a streak", () => {
  const invalid = { ...day("2027-01-01"), goal: 0 };
  deepStrictEqual(streak([invalid], 30, "2027-01-02"), {
    current: 0,
    longest: 0,
    total: 0,
  });
});
