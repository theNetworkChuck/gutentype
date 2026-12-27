import { deepStrictEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import { IdbDays } from "./index.ts";

const today = "2027-01-02";
const minute = 60_000;

for (const name of [
  "UnknownError",
  "QuotaExceededError",
  "SecurityError",
  "InvalidStateError",
]) {
  test(`open ${name} keeps the typing in temporary storage`, async (t) => {
    const factory = new IDBFactory();
    t.mock.method(factory, "open", () => {
      throw new DOMException("refused", name);
    });
    const store = new IdbDays(factory, () => today);
    await store.setGoal(10);
    await store.add(12 * minute);
    const { days, temporary } = await store.read();
    equal(temporary, true);
    deepStrictEqual(days, [{ date: today, minutes: 12, goal: 10, met: true }]);
  });
}

test(
  "an open that never answers cannot hang the page",
  { timeout: 1500 },
  async (t) => {
    const factory = new IDBFactory();
    t.mock.method(factory, "open", () => ({}));
    const store = new IdbDays(factory, () => today);

    await Promise.all([store.add(minute), store.read()]);
    const state = await store.read();
    equal(state.temporary, true);
    equal(state.days[0].minutes, 1);
  },
);

test("a failed write keeps earlier days and applies the increment once", async (t) => {
  const factory = new IDBFactory();
  let date = "2027-01-01";
  const store = new IdbDays(factory, () => date);
  await store.setGoal(10);
  await store.add(12 * minute);
  date = today;
  await store.add(6 * minute);
  t.mock.method(IDBObjectStore.prototype, "put", () => {
    throw new DOMException("full", "QuotaExceededError");
  });
  await Promise.all([store.add(3 * minute), store.add(minute)]);
  const { days, goal, temporary } = await store.read();
  equal(goal, 10);
  equal(temporary, true);
  deepStrictEqual(days, [
    { date: "2027-01-01", minutes: 12, goal: 10, met: true },
    { date: today, minutes: 10, goal: 10, met: true },
  ]);
});

test(
  "a stalled transaction falls back with the previously committed minutes",
  { timeout: 1500 },
  async (t) => {
    const store = new IdbDays(new IDBFactory(), () => today);
    await store.setGoal(10);
    await store.add(5 * minute);
    t.mock.method(IDBDatabase.prototype, "transaction", () => ({
      objectStore: () => ({ get: () => ({}), getAll: () => ({}) }),
      abort: () => {},
    }));

    await store.add(6 * minute);
    const state = await store.read();
    equal(state.temporary, true);
    equal(state.days[0].minutes, 11);
  },
);

for (const kind of ["missing", "refused"]) {
  test(`Learn and Read share this page's progress when storage is ${kind}`, async (t) => {
    const factory = kind === "missing" ? null : new IDBFactory();
    if (factory)
      t.mock.method(factory, "open", () => {
        throw new DOMException("denied", "SecurityError");
      });
    const learn = new IdbDays(factory, () => today);
    const read = new IdbDays(factory, () => today);
    await learn.clear();
    await learn.setGoal(30);
    await Promise.all([learn.add(10 * minute), read.add(20 * minute)]);
    const expected = {
      goal: 30,
      owner: null,
      temporary: true,
      days: [{ date: today, goal: 30, minutes: 30, met: true }],
    };
    deepStrictEqual(await read.read(), expected);
    deepStrictEqual(await learn.read(), expected);
    await read.clear();
    equal((await learn.read()).days.length, 0);
  });
}
