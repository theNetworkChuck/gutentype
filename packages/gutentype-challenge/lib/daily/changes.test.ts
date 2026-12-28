import { deepStrictEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import { IdbDays } from "./index.ts";

test("subscribers see both committed dates and can stop listening", async () => {
  const factory = new IDBFactory();
  const learn = new IdbDays(factory);
  const home = new IdbDays(factory);
  const notices: string[][] = [];
  const stop = home.subscribe((dates) => notices.push([...dates]));
  try {
    await learn.setGoal(30);
    await learn.add(50_000, new Date(2027, 0, 2, 0, 0, 5).getTime());
    deepStrictEqual(notices, [[], ["2027-01-01", "2027-01-02"]]);
    await learn.put((await learn.read()).days);
    equal(notices.length, 2);
    await learn.clear();
    deepStrictEqual(notices.at(-1), []);
  } finally {
    stop();
  }
  await learn.setGoal(10);
  equal(notices.length, 3);
});

test(
  "an independent tab hears writes even when the writer has no subscriber",
  { timeout: 1500 },
  async () => {
    const writer = new IdbDays(new IDBFactory(), () => "2027-01-02");
    const reader = new IdbDays(new IDBFactory());
    const arrived = Promise.withResolvers<readonly string[]>();
    const stop = reader.subscribe(arrived.resolve);
    try {
      await writer.add(1000);
      deepStrictEqual(await arrived.promise, ["2027-01-02"]);
    } finally {
      stop();
    }
  },
);

test("local midnight refreshes the page every day until unsubscribe", (t) => {
  const start = new Date(2027, 2, 13, 23, 59, 59, 990);
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: start.getTime() });
  const notices: string[][] = [];
  const store = new IdbDays(null);
  const stop = store.subscribe((dates) => notices.push([...dates]));
  try {
    t.mock.timers.tick(9);
    equal(notices.length, 0);
    t.mock.timers.tick(1);
    deepStrictEqual(notices, [[]]);
    const untilNext =
      new Date(2027, 2, 15).getTime() - new Date(2027, 2, 14).getTime();
    t.mock.timers.tick(untilNext);
    deepStrictEqual(notices, [[], []]);
  } finally {
    stop();
  }
  t.mock.timers.tick(26 * 60 * 60 * 1000);
  equal(notices.length, 2);
});
