import { deepStrictEqual, equal, rejects } from "node:assert/strict";
import { test } from "node:test";
import {
  createReadTimer,
  dailyGoal,
  type DayRecord,
  IdbDays,
  isDayRecord,
  isDayRecordBatch,
  mergeDayRecords,
  streak,
} from "./index.ts";

const empty = { goal: null, days: [], owner: null, temporary: false };
const today = "2028-03-01";
const earlier = Object.freeze({
  date: "2028-02-28",
  goal: 30,
  minutes: 10,
  met: false,
});
const earned = Object.freeze({
  date: "2028-02-29",
  goal: 5,
  minutes: 5,
  met: true,
});
const later = Object.freeze({ ...earlier, date: today, minutes: 0.5 });

test("first sign-in takes the larger minutes once and retains a smaller day's win", () => {
  const local = Object.freeze([earned, earlier]);
  const other = { ...earlier, date: earned.date };
  const account = Object.freeze([later, other]);
  const merged = [earlier, { ...other, goal: earned.goal, met: true }, later];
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
    "2027-02-29",
    "2028-02-30",
    "2028-13-01",
    "2028-02-00",
    "2028-3-1",
    "0000-01-01",
    "2028-03-02",
    "2028-02-29T00:00:00Z",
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
    [earlier, { ...later, date: "2028-03-02" }],
    Array(1),
  ]) {
    equal(isDayRecordBatch(invalid, today), false);
  }
});

test("a fresh browser starts empty and goal changes do not invent typing", async () => {
  const factory = new IDBFactory();
  const store = new IdbDays(factory, () => today);
  deepStrictEqual(await store.read(), empty);
  equal(await store.setGoal(10), null);
  equal(await store.add(0), null);
  deepStrictEqual(await new IdbDays(factory).read(), { ...empty, goal: 10 });
});

test("retyping a verse on another day never replaces its first day's typing", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", () => {
    throw new Error();
  });
  const factory = new IDBFactory();
  let date: string = earned.date;
  const store = new IdbDays(factory, () => date);
  const typeVerse = async () => {
    const gap = createReadTimer();
    for (let i = 0; i <= 6; i++) await store.add(gap(i * 10_000));
  };
  await store.setGoal(5);
  await store.add(4 * 60_000);
  await typeVerse();
  deepStrictEqual((await store.read()).days, [earned]);
  date = today;
  await store.setGoal(30);
  await typeVerse();
  await typeVerse();
  const { days, goal } = await new IdbDays(factory).read();
  equal(goal, 30);
  deepStrictEqual(days, [earned, { ...later, minutes: 2 }]);
  equal(dailyGoal(days, goal, today).minutes, 2);
  deepStrictEqual(streak(days, goal, today), {
    current: 1,
    longest: 1,
    total: 1,
  });
  equal(fetch.mock.callCount(), 0);
});

test("lowering the goal persists today's win and leaves earlier days alone", async () => {
  const factory = new IDBFactory();
  const store = new IdbDays(factory, () => today);
  await store.put([earlier, earned]);
  await store.add(12 * 60_000);
  const win = { date: today, minutes: 12, goal: 10, met: true };
  deepStrictEqual(await store.setGoal(10), win);
  const { days, goal } = await new IdbDays(factory).read();
  deepStrictEqual(days, [earlier, earned, win]);
  deepStrictEqual(streak(days, goal, today), {
    current: 2,
    longest: 2,
    total: 2,
  });
  await store.setGoal(0);
  const off = await new IdbDays(factory).read();
  equal(off.goal, 0);
  deepStrictEqual(off.days, days);
  equal(streak(off.days, off.goal, today).current, 0);
});

test("typing with the goal off is local and never earns a zero-minute goal", async () => {
  const factory = new IDBFactory();
  const store = new IdbDays(factory, () => today);
  await store.setGoal(0);
  await store.add(60_000);
  const state = await new IdbDays(factory).read();
  deepStrictEqual(state, {
    ...empty,
    goal: 0,
    days: [{ date: today, minutes: 1, goal: 0, met: false }],
  });
  equal(isDayRecordBatch(state.days, today), false);
  deepStrictEqual(await store.setGoal(1), state.days[0]);
  equal(dailyGoal((await store.read()).days, 1, today).met, false);
  equal(streak((await store.read()).days, 1, today).total, 0);
  const active = await store.add(60_000);
  deepStrictEqual(active, { date: today, minutes: 1, goal: 1, met: true });
});

test("overlapping increments from two tabs cannot lose time", async () => {
  const factory = new IDBFactory();
  const a = new IdbDays(factory, () => today);
  const b = new IdbDays(factory, () => today);
  await a.setGoal(1);
  await Promise.all(
    Array.from({ length: 120 }, (_, i) => (i % 2 ? a : b).add(500)),
  );
  deepStrictEqual((await b.read()).days, [
    { date: today, goal: 1, minutes: 1, met: true },
  ]);
});

test("queued writes use the date at input, even before the database has opened", async () => {
  const factory = new IDBFactory();
  let date: string = earlier.date;
  const store = new IdbDays(factory, () => date);
  await store.setGoal(30);
  const first = store.add(earlier.minutes * 60_000);
  date = today;
  await Promise.all([first, store.add(later.minutes * 60_000)]);
  date = earlier.date;
  deepStrictEqual((await store.read()).days, [earlier, later]);
});

test("a stale incoming copy cannot undo more typing or a win", async () => {
  const store = new IdbDays(new IDBFactory(), () => today);
  await store.setGoal(30);
  await store.add(12 * 60_000);
  await store.put([earned, { ...later, minutes: 5, goal: 5, met: true }]);
  await store.put([later]);
  deepStrictEqual((await store.read()).days, [
    earned,
    { ...later, goal: 5, minutes: 12, met: true },
  ]);
});

for (const storage of ["IndexedDB", "memory"]) {
  test(`${storage}: a win from incoming minutes survives midnight under the active goal`, async () => {
    let date: string = today;
    const store = new IdbDays(
      storage === "memory" ? null : new IDBFactory(),
      () => date,
    );
    await store.setGoal(5);
    await store.put([earlier, { ...earlier, date: today }]);
    const active = await store.read();
    equal(dailyGoal(active.days, active.goal, date).met, true);
    date = "2028-03-02";
    const { days, goal } = await store.read();
    deepStrictEqual(streak(days, goal, date), {
      current: 1,
      longest: 1,
      total: 1,
    });
    deepStrictEqual(days, [
      earlier,
      { ...earlier, date: today, goal: 5, met: true },
    ]);
  });
}

test("a bad write leaves both stores intact and clear removes both", async () => {
  const factory = new IDBFactory();
  const store = new IdbDays(factory, () => today);
  await store.setGoal(5);
  await store.put([earned]);
  await rejects(store.setGoal(121), RangeError);
  await rejects(store.add(NaN), RangeError);
  await rejects(store.put([earlier, { ...later, minutes: 1441 }]), RangeError);
  deepStrictEqual(await store.read(), { ...empty, goal: 5, days: [earned] });
  await store.clear();
  deepStrictEqual(await new IdbDays(factory).read(), empty);
});

test("blocked storage still permits typing in memory", async () => {
  const store = new IdbDays(null, () => today);
  await store.clear();
  await store.setGoal(5);
  await store.put([earlier]);
  await store.add(60_000);
  await store.add(4 * 60_000);
  deepStrictEqual(await store.read(), {
    ...empty,
    temporary: true,
    goal: 5,
    days: [earlier, { ...earned, date: today }],
  });
  await store.clear();
  deepStrictEqual(await store.read(), { ...empty, temporary: true });
});

test("a fresh pull waits for the setting instead of awarding a permanent win at 30", async () => {
  const store = new IdbDays(new IDBFactory(), () => today);
  const incoming = { date: today, minutes: 40, goal: 60, met: false };
  await store.put([incoming]);
  deepStrictEqual((await store.read()).days, [incoming]);
  deepStrictEqual(await store.setGoal(60), incoming);
  equal(streak((await store.read()).days, 60, today).total, 0);
});

test("typing before settings arrive does not earn a guessed goal", async () => {
  const store = new IdbDays(new IDBFactory(), () => today);
  equal((await store.add(31 * 60_000))!.met, false);
  equal((await store.setGoal(60))!.met, false);
  equal(dailyGoal((await store.read()).days, null, today).met, false);
});

test("never chosen differs from an explicit 30 even after reopening", async () => {
  const factory = new IDBFactory();
  const store = new IdbDays(factory, () => today);
  equal((await store.read()).goal, null);
  await store.setGoal(30);
  equal((await new IdbDays(factory).read()).goal, 30);
});

test("a lesson straddling local midnight earns yesterday and starts today", async () => {
  const store = new IdbDays(new IDBFactory(), () => today);
  await store.setGoal(30);
  const end = new Date(2028, 2, 1, 0, 0, 5).getTime();
  await store.add(29.5 * 60_000, end - 50_000);
  const last = await store.add(50_000, end);
  const after = { date: today, minutes: 5 / 60, goal: 30, met: false };
  deepStrictEqual(last, after);
  const { days, goal } = await store.read();
  deepStrictEqual(days, [
    { date: "2028-02-29", minutes: 30.25, goal: 30, met: true },
    after,
  ]);
  equal(streak(days, goal, today).current, 1);
});

test("an exact midnight end credits only the previous local date", async () => {
  const store = new IdbDays(new IDBFactory(), () => today);
  await store.setGoal(10);
  const midnight = new Date(2028, 2, 1).getTime();
  equal((await store.add(600_000, midnight))!.date, "2028-02-29");
  equal((await store.read()).days.length, 1);
  await rejects(store.add(1, NaN), RangeError);
});

test("raising the goal after a win saves tomorrow's target separately", async () => {
  const store = new IdbDays(new IDBFactory(), () => today);
  await store.setGoal(7);
  const win = await store.add(420_000);
  await store.setGoal(60);
  const { days, goal } = await store.read();
  deepStrictEqual(days, [win]);
  equal(goal, 60);
  equal(dailyGoal(days, goal, today).goal, 7);
  equal(streak(days, goal, today).total, 1);
});

test("server dates begin on the configurable ship day, never in year one", () => {
  const floor = "2026-12-27";
  const first = { ...earlier, date: floor };
  const prior = { ...earlier, date: "2026-12-26" };
  equal(isDayRecord({ ...earlier, date: "0001-01-01" }, today), false);
  equal(isDayRecord(prior, today), false);
  equal(isDayRecord(first, today), true);
  equal(isDayRecordBatch([prior, first], today), false);
  equal(isDayRecordBatch([first], today, "2026-12-28"), false);
  equal(isDayRecordBatch([prior, first], today, prior.date), true);
  equal(isDayRecord(first, today, "2026-02-30"), false);
  equal(isDayRecordBatch([], today, ""), false);
});

test("an oversized batch is refused before inspecting even its first row", () => {
  const rows = Array.from({ length: 3700 }, (_, i) => ({
    ...earlier,
    date: new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10),
  }));
  equal(isDayRecordBatch(rows, "2038-01-01"), true);
  for (const size of [3701, 739978]) {
    const tooMany = new Array(size);
    Object.defineProperty(tooMany, 0, {
      get() {
        throw new Error("walked an oversized batch");
      },
    });
    equal(isDayRecordBatch(tooMany, "2038-01-01"), false);
  }
});

test("invalid rows never poison either side of a merge", () => {
  for (const bad of [
    ...[NaN, "900", 99999, -1, Infinity].map((minutes) => ({
      ...earlier,
      minutes,
    })),
    { ...earlier, goal: 0, met: true },
    { ...earlier, date: "2028-02-30" },
    null,
  ]) {
    deepStrictEqual(mergeDayRecords([bad], [earlier]), [earlier]);
    deepStrictEqual(mergeDayRecords([earlier], [bad]), [earlier]);
  }
});

test("merging multiple wins uses the smaller earned target regardless of minutes", () => {
  const a = { ...earned, goal: 10, minutes: 10 };
  const b = { ...earned, goal: 60, minutes: 20, met: false };
  deepStrictEqual(mergeDayRecords([a], [b]), [{ ...a, minutes: 20 }]);
  deepStrictEqual(mergeDayRecords([a, b], [earned]), [
    { ...earned, minutes: 20 },
  ]);
});

test("every grouping agrees, including zero goals and conflicting met flags", () => {
  const rows: DayRecord[] = [];
  for (const minutes of [0, 1, 15, 1440]) {
    for (const goal of [0, 1, 15, 120]) {
      rows.push({ date: today, minutes, goal, met: false });
      if (goal) rows.push({ date: today, minutes, goal, met: true });
    }
  }
  for (const x of rows) {
    deepStrictEqual(mergeDayRecords([x], [x]), [x]);
    for (const y of rows) {
      const xy = mergeDayRecords([x], [y]);
      deepStrictEqual(xy, mergeDayRecords([y], [x]));
      equal(xy[0].minutes, Math.max(x.minutes, y.minutes));
      equal(xy[0].met, x.met || y.met);
      for (const z of rows) {
        deepStrictEqual(
          mergeDayRecords(xy, [z]),
          mergeDayRecords([x], mergeDayRecords([y], [z])),
        );
      }
    }
  }
});

test("off minutes cannot sync or win, including when the goal is switched on again", async () => {
  const store = new IdbDays(new IDBFactory(), () => today);
  await store.setGoal(30);
  await store.add(20 * 60_000);
  await store.setGoal(0);
  await store.add(30 * 60_000);
  const off = await store.read();
  deepStrictEqual(off.days, [
    { date: today, minutes: 50, goal: 0, met: false },
  ]);
  equal(isDayRecord(off.days[0], today), false);
  equal(streak(off.days, off.goal, today).total, 0);
  await store.setGoal(30);
  const back = await store.read();
  deepStrictEqual(back.days, [
    { date: today, minutes: 20, goal: 30, met: false },
  ]);
  equal(streak(back.days, back.goal, today).total, 0);
});

test("switching off after a win never adds off minutes to the earned row", async () => {
  const factory = new IDBFactory();
  const store = new IdbDays(factory, () => today);
  await store.setGoal(7);
  const win = await store.add(7 * 60_000);
  await store.setGoal(0);
  await store.add(50 * 60_000);
  const next = new IdbDays(factory, () => today);
  deepStrictEqual((await next.read()).days, [win]);
  await next.setOwner("first", 60);
  deepStrictEqual((await next.read()).days, [win]);
});

test("switching off cannot rewrite a prior day's active minutes", async () => {
  let date: string = today;
  const store = new IdbDays(new IDBFactory(), () => date);
  await store.setGoal(10);
  await store.add(2 * 60_000);
  await store.setGoal(0);
  await store.add(30 * 60_000);
  await store.setGoal(10);
  const before = await store.read();
  date = "2028-03-02";
  await store.setGoal(0);
  deepStrictEqual((await store.read()).days, before.days);
});
