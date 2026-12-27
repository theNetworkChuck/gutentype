import { deepStrictEqual, equal, rejects } from "node:assert/strict";
import { test } from "node:test";
import { dailyDbName, IdbDays, isDayRecord, streak } from "./index.ts";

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

for (const kind of ["IndexedDB", "memory"]) {
  test(`${kind} claims guest days once and cannot replay them into another account`, async () => {
    const factory = kind === "memory" ? null : new IDBFactory();
    const guest = new IdbDays(factory, () => today);
    const a = new IdbDays(factory, () => today);
    const b = new IdbDays(factory, () => today);
    await guest.clear();
    await guest.setGoal(30);
    await guest.add(12 * minute);
    const claimed = await a.setOwner("a", 10);
    equal(claimed.goal, 10);
    equal(claimed.owner, "a");
    deepStrictEqual(claimed.days, [
      { date: today, minutes: 12, goal: 10, met: true },
    ]);
    const prior = { date: "2027-01-01", minutes: 9, goal: 10, met: false };
    await a.put([prior], "a");
    equal((await guest.read()).days.length, 0);
    equal(await guest.add(minute), null);
    equal((await new IdbDays(factory).setOwner("a")).days.length, 2);
    const switched = await b.setOwner("b");
    deepStrictEqual(switched, {
      owner: "b",
      goal: null,
      days: [],
      temporary: kind === "memory",
    });
    await b.setGoal(60);
    await b.add(minute);
    await a.put(claimed.days, "a");
    await b.put([prior], "a");
    await b.put([prior]);
    await a.setGoal(1);
    await a.add(40 * minute);
    await a.clear();
    equal((await a.read()).days.length, 0);
    const state = await b.read();
    deepStrictEqual(state.days, [
      { date: today, minutes: 1, goal: 60, met: false },
    ]);
    const out = await b.signOut();
    deepStrictEqual(out, {
      owner: null,
      goal: null,
      days: [],
      temporary: kind === "memory",
    });
    await b.put([prior], "b");
    equal((await guest.read()).days.length, 0);
    await guest.setGoal(30);
    await guest.add(2 * minute);
    const back = await a.setOwner("a", null);
    equal(back.goal, 30);
    equal(back.days[0].minutes, 2);
    await a.signOut();
  });
}

test("a resolved account goal earns today's minutes before tomorrow, including a first pull", async () => {
  let date = today;
  const store = new IdbDays(new IDBFactory(), () => date);
  await store.setOwner("first", 10);
  await store.put([{ date, minutes: 12, goal: 60, met: false }], "first");
  equal((await store.read()).days[0].met, true);
  date = "2027-01-03";
  const { days, goal } = await store.read();
  equal(streak(days, goal, date).current, 1);
  await store.setOwner("second", 60);
  await store.put([{ date, minutes: 40, goal: 60, met: false }], "second");
  equal((await store.read()).days[0].met, false);
  await rejects(store.setOwner("", 5), RangeError);
  await rejects(store.setOwner("third", 200), RangeError);
  equal((await store.read()).owner, "second");
});

async function rawDays(factory: IDBFactory, rows: unknown[] = []) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = factory.open(dailyDbName);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<unknown[]>((resolve, reject) => {
      const tx = db.transaction("days", "readwrite");
      const days = tx.objectStore("days");
      for (const row of rows) days.put(row);
      const all = days.getAll();
      tx.oncomplete = () => resolve(all.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

test("a newer field survives reading, more typing and a pull without entering wire rows", async () => {
  const factory = new IDBFactory();
  const store = new IdbDays(factory, () => today);
  await store.setGoal(10);
  const known = { date: today, goal: 10, minutes: 7, met: false };
  const extra = { ...known, future: { sequence: 42 } };
  await rawDays(factory, [extra]);
  equal(isDayRecord(extra, today), false);
  deepStrictEqual((await store.read()).days, [known]);
  deepStrictEqual(await rawDays(factory), [extra]);
  await store.add(minute);
  deepStrictEqual(await rawDays(factory), [{ ...extra, minutes: 8 }]);
  await store.put([{ ...known, minutes: 12 }]);
  deepStrictEqual(await rawDays(factory), [
    { ...extra, minutes: 12, met: true },
  ]);
  deepStrictEqual((await store.read()).days, [
    { ...known, minutes: 12, met: true },
  ]);
});

test("corrupt rows cannot enter a snapshot or contribute to subsequent typing", async () => {
  const factory = new IDBFactory();
  const store = new IdbDays(factory, () => today);
  await store.setGoal(10);
  const good = { date: "2027-01-01", goal: 10, minutes: 11, met: true };
  await rawDays(factory, [
    good,
    { ...good, date: today, minutes: 99999 },
    { ...good, date: "2027-01-03", goal: 0 },
    { ...good, date: "2027-02-30" },
    { ...good, date: "2027-01-04", minutes: "900" },
  ]);
  deepStrictEqual((await store.read()).days, [good]);
  deepStrictEqual(await store.add(minute), {
    date: today,
    goal: 10,
    minutes: 1,
    met: false,
  });
});

for (const event of ["close", "versionchange"] as const) {
  test(`a database ${event} reopens storage without discarding minutes`, async (t) => {
    const factory = new IDBFactory();
    const open = t.mock.method(factory, "open");
    const store = new IdbDays(factory, () => today);
    await store.setGoal(10);
    await store.add(9 * minute);
    const db = open.mock.calls[0].result!.result;
    if (event === "close") {
      db.close();
      db.onclose?.(new Event("close"));
    } else {
      db.onversionchange?.(new IDBVersionChangeEvent("versionchange"));
    }
    await store.add(minute);
    equal(open.mock.callCount(), 2);
    const { days, temporary } = await store.read();
    equal(temporary, false);
    deepStrictEqual(days, [{ date: today, goal: 10, minutes: 10, met: true }]);
  });
}

test("signing out after a failed write removes the account's last durable copy", async (t) => {
  const factory = new IDBFactory();
  const store = new IdbDays(factory, () => today);
  await store.setOwner("first", 10);
  await store.add(7 * minute);
  const quota = t.mock.method(IDBObjectStore.prototype, "put", () => {
    throw new DOMException("full", "QuotaExceededError");
  });
  await store.add(2 * minute);
  quota.mock.restore();
  equal((await store.read()).temporary, true);
  equal((await store.read()).days[0].minutes, 9);
  equal((await rawDays(factory)).length, 1);
  await store.signOut();
  deepStrictEqual(await rawDays(factory), []);
});

for (const kind of ["IndexedDB", "memory"]) {
  test(`${kind} session expiry hides unsynced days until the same account returns`, async () => {
    const factory = kind === "memory" ? null : new IDBFactory();
    let date = "2027-01-01";
    const open = () => new IdbDays(factory, () => date);
    const account = open();
    await account.clear();
    await account.setOwner("first", 10);
    await account.add(12 * minute);
    const saved = await account.read();
    const guest = open();
    const empty = await guest.setOwner(null);
    deepStrictEqual(empty, {
      owner: null,
      goal: null,
      days: [],
      temporary: kind === "memory",
    });
    equal(await account.add(minute), null);
    await guest.setGoal(5);
    equal(streak((await guest.read()).days, 5, date).total, 0);
    date = today;
    await guest.add(3 * minute);
    const next = open();
    const later = await next.setOwner(null);
    deepStrictEqual(later.days, [{ date, goal: 5, minutes: 3, met: false }]);
    equal(later.goal, 5);
    const returned = await next.setOwner("first");
    equal(returned.goal, 10);
    deepStrictEqual(returned.days, [
      ...saved.days,
      { date, goal: 10, minutes: 3, met: false },
    ]);
    await next.put(
      [
        { ...saved.days[0], minutes: 8, met: false },
        { date, goal: 10, minutes: 5, met: false },
      ],
      "first",
    );
    deepStrictEqual((await next.read()).days, [
      ...saved.days,
      { date, goal: 10, minutes: 5, met: false },
    ]);
    await next.signOut();
    const returning = open();
    deepStrictEqual((await returning.setOwner("first")).days, []);
    await returning.signOut();
  });
}

test("a different login receives only the guest days and permanently drops the expired account", async () => {
  const factory = new IDBFactory();
  const store = new IdbDays(factory, () => today);
  await store.setOwner("first", 10);
  await store.add(12 * minute);
  await store.setGoal(0);
  await store.add(50 * minute);
  const guest = new IdbDays(factory, () => today);
  await guest.setOwner(null);
  await guest.setGoal(20);
  await guest.add(4 * minute);
  const second = await guest.setOwner("second", 7);
  deepStrictEqual(second.days, [
    { date: today, goal: 7, minutes: 4, met: false },
  ]);
  await store.signOut();
  deepStrictEqual(await guest.read(), second);
  await guest.setOwner(null);
  deepStrictEqual((await guest.setOwner("first")).days, []);
  deepStrictEqual((await guest.setOwner("second")).days, []);
});

test("clearing guest progress preserves a hidden account and its disabled minutes", async () => {
  const factory = new IDBFactory();
  const account = new IdbDays(factory, () => today);
  await account.setOwner("first", 0);
  await account.add(12 * minute);
  const guest = new IdbDays(factory, () => today);
  await guest.setOwner(null);
  await guest.add(minute);
  await guest.clear();
  const back = await guest.setOwner("first");
  equal(back.goal, 0);
  deepStrictEqual(back.days, [
    { date: today, minutes: 12, met: false, goal: 0 },
  ]);
  await guest.signOut();
  deepStrictEqual((await guest.setOwner("first")).days, []);
});

test("a failed transition to guest leaves the saved account on disk", async (t) => {
  const factory = new IDBFactory();
  const store = new IdbDays(factory, () => today);
  await store.setOwner("first", 10);
  await store.add(5 * minute);
  const initial = await rawDays(factory);
  t.mock.method(IDBObjectStore.prototype, "put", () => {
    throw new DOMException("full", "QuotaExceededError");
  });
  const guest = await store.setOwner(null);
  equal(guest.temporary, true);
  deepStrictEqual(guest.days, []);
  deepStrictEqual(await rawDays(factory), initial);
});
