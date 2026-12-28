import { deepStrictEqual, equal } from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { IdbDays, localDate, streak } from "./index.ts";

function localClock(t: TestContext, zone: string) {
  const original = process.env.TZ;
  process.env.TZ = zone;
  t.after(() => {
    if (original == null) delete process.env.TZ;
    else process.env.TZ = original;
  });
  t.mock.timers.enable({ apis: ["Date"] });
}

test("the default store clock follows local dates on both sides of UTC midnight", async (t) => {
  localClock(t, "America/Chicago");
  t.mock.timers.setTime(Date.parse("2027-03-15T04:59:59.000Z"));
  equal(localDate(), "2027-03-14");
  const store = new IdbDays(new IDBFactory());
  await store.setGoal(10);
  equal((await store.add(9 * 60_000))!.date, "2027-03-14");
  equal((await store.setGoal(9))!.met, true);
  t.mock.timers.setTime(Date.parse("2027-03-15T05:00:01.000Z"));
  await store.add(2_000);
  const state = await store.read();
  deepStrictEqual(state.days, [
    { date: "2027-03-14", goal: 9, minutes: 541 / 60, met: true },
    { date: "2027-03-15", goal: 9, minutes: 1 / 60, met: false },
  ]);
});

for (const [zone, month, first, hour] of [
  ["America/Chicago", 3, 11, 23],
  ["America/Chicago", 11, 4, 23],
  ["Pacific/Kiritimati", 3, 11, 1],
] as const) {
  test(`seven days through the store with a 7-minute goal in ${zone} month ${month}`, async (t) => {
    localClock(t, zone);
    const dates = Array.from({ length: 7 }, (_, i) => {
      const date = new Date(Date.UTC(2027, month - 1, first + i))
        .toISOString()
        .slice(0, 10);
      const now = new Date(2027, month - 1, first + i, hour, 30).getTime();
      return { date, now };
    });
    // Every absent/short/met history uses the store. Also exercise the full
    // seven-day run with actual IDB transactions and a fresh reader.
    for (let n = 0; n < 3 ** 7; n++) {
      const pattern = n.toString(3).padStart(7, "0");
      const factory = pattern === "2222222" ? new IDBFactory() : null;
      const store = new IdbDays(factory);
      await store.clear();
      t.mock.timers.setTime(dates[0].now);
      await store.setGoal(7);
      const expected = [];
      for (const [i, { date, now }] of dates.entries()) {
        t.mock.timers.setTime(now);
        if (pattern[i] === "0") continue;
        const minutes = pattern[i] === "2" ? 7 : 6;
        await store.add(minutes * 60_000);
        expected.push({ date, minutes, goal: 7, met: minutes === 7 });
      }
      const { days, goal } = await new IdbDays(factory).read();
      deepStrictEqual(days, expected, pattern);
      equal(goal, 7);
      const runs = pattern.split(/[01]/).map((run) => run.length);
      deepStrictEqual(
        streak(days, goal),
        {
          current: pattern.replace(/[01]$/, "").match(/2*$/)![0].length,
          longest: Math.max(...runs),
          total: runs.reduce((a, b) => a + b, 0),
        },
        pattern,
      );
    }
  });
}
