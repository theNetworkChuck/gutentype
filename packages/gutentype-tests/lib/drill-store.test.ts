// ISC-199, the store: a drill's result is kept in this browser under its owner, survives a reload, is never given to
// another account, and is out of the browser once its owner is forgotten.
import "fake-indexeddb/auto";
import { deepEqual, equal, notEqual, ok, rejects } from "node:assert/strict";
import { test } from "node:test";
import {
  createDrillStore,
  type DrillResult,
  drillsDbName,
  drillsStoreName,
} from "@gutentype/engine";
import { IDBFactory } from "fake-indexeddb";

const result = (id: string, more: Partial<DrillResult> = {}): DrillResult => ({
  id,
  at: Number(id.replace(/\D/g, "")) || 1,
  request: { kind: "words", pack: "bsb", book: "acts", chapter: 13 },
  finished: true,
  passed: true,
  items: [
    {
      ...{ pack: "bsb", book: "acts", chapter: 13, verse: 19 },
      word: "vanquished",
      before: { speed: 250, misses: 2 },
      drilled: { speed: 370.5, misses: 1 / 3 },
      passed: true,
    },
  ],
  ...more,
});

const ids = (results: readonly DrillResult[]) => results.map(({ id }) => id);

/** What a page opened now shows this owner. */
async function reload(db: IDBFactory, owner: string | null) {
  const store = createDrillStore(db);
  equal(store.view(owner).pending, true, "nothing is known before it is read");
  await store.load(owner);
  equal(store.view(owner).pending, false);
  return store.view(owner).results;
}

/** Everything the browser holds, whoever may see it. */
async function rows(db: IDBFactory): Promise<any[]> {
  const opened = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = db.open(drillsDbName);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const all = opened
        .transaction(drillsStoreName)
        .objectStore(drillsStoreName)
        .getAll();
      all.onsuccess = () => resolve(all.result);
      all.onerror = () => reject(all.error);
    });
  } finally {
    opened.close();
  }
}

test("a result survives a reload just as it was kept, the oldest first", async () => {
  const db = new IDBFactory();
  const store = createDrillStore(db);
  await store.load("a");
  await store.keep("a", result("d2", { request: { kind: "clean" } }));
  await store.keep("a", result("d1"));
  deepEqual(await reload(db, "a"), [
    result("d1"),
    result("d2", { request: { kind: "clean" } }),
  ]);
});

test("a drill left partway keeps the words already passed, and says that it was not finished", async () => {
  const db = new IDBFactory();
  const store = createDrillStore(db);
  await store.load(null);
  const [passed] = result("d1").items;
  const left = { ...passed, word: "nations", drilled: null, passed: false };
  const partway = { finished: false, passed: false };
  await store.keep(null, result("d1", { ...partway, at: 10 }));
  await store.keep(
    null,
    result("d1", { ...partway, at: 20, items: [passed, left] }),
  );
  const [kept, ...more] = await reload(db, null);
  equal(more.length, 0, "it is kept again as it goes, not once more");
  deepEqual(
    [kept.at, kept.finished, kept.items.map(({ passed }) => passed)],
    [20, false, [true, false]],
  );
});

test("one account's results are never given to another, nor to the signed-out browser", async () => {
  const db = new IDBFactory();
  const store = createDrillStore(db);
  await store.load("a");
  await store.keep("a", result("d1"));
  deepEqual(ids(await reload(db, "b")), []);
  deepEqual(ids(await reload(db, null)), []);
  await store.load("b");
  await store.keep("b", result("d2"));
  deepEqual(ids(store.view("a").results), ["d1"]);
  deepEqual(ids(store.view("b").results), ["d2"]);
  // One account id that begins as another does.
  await store.keep("ab", result("d3"));
  deepEqual(ids(await reload(db, "a")), ["d1"]);
  deepEqual(ids(await reload(db, "b")), ["d2"]);
});

test("what was done signed out goes to the first account that signs in, and to no other", async () => {
  const db = new IDBFactory();
  const guest = createDrillStore(db);
  await guest.load(null);
  await guest.keep(null, result("d1"));
  deepEqual(ids(await reload(db, null)), ["d1"], "still there, signed out");
  deepEqual(ids(await reload(db, "a")), ["d1"]);
  deepEqual(ids(await reload(db, null)), []);
  deepEqual(ids(await reload(db, "b")), []);
  deepEqual(ids(await reload(db, "a")), ["d1"]);
  deepEqual(
    (await rows(db)).map(({ owner, id }) => [owner, id]),
    [["a", "d1"]],
  );
});

test("two tabs signing in at once hand a result over once", async () => {
  const db = new IDBFactory();
  await createDrillStore(db).keep(null, result("d1"));
  const [a, b] = await Promise.all([reload(db, "a"), reload(db, "b")]);
  equal(a.length + b.length, 1);
  equal((await rows(db)).length, 1);
});

test("a forgotten owner's results are out of the browser, and nobody else's", async () => {
  const db = new IDBFactory();
  const store = createDrillStore(db);
  await store.keep("a", result("a1"));
  await store.keep("b", result("b1"));
  // What is on its way when the owner is forgotten does not land after it.
  void store.keep("a", result("a2"));
  void store.load("a");
  const forgotten = store.forget("a");
  await store.keep(null, result("guest1"));
  await forgotten;
  deepEqual(store.view("a"), { results: [], pending: false });
  deepEqual(
    (await rows(db)).map(({ owner, id }) => [owner, id]),
    [
      [0, "guest1"],
      ["b", "b1"],
    ],
  );
  deepEqual(await reload(db, "b"), [result("b1"), result("guest1")]);
});

test("an owner's results that the browser does not let go are not said to be gone", async () => {
  const closed = {
    open() {
      throw new Error("blocked");
    },
  } as unknown as IDBFactory;
  const store = createDrillStore(closed);
  await rejects(store.forget("a"));
});

test("a browser that refuses storage keeps a result as long as the page is open", async () => {
  const refuses = {
    open() {
      throw new Error("blocked");
    },
  } as unknown as IDBFactory;
  for (const factory of [refuses, null]) {
    const store = createDrillStore(factory);
    await store.keep(null, result("d1"));
    await store.load(null);
    deepEqual(ids(store.view(null).results), ["d1"]);
    await store.load("a");
    deepEqual(ids(store.view("a").results), ["d1"]);
    deepEqual(store.view(null).results, []);
  }
});

test("a row that cannot be read does not take the others with it", async () => {
  const db = new IDBFactory();
  await createDrillStore(db).keep("a", result("d1"));
  const opened = await new Promise<IDBDatabase>((resolve) => {
    const request = db.open(drillsDbName);
    request.onsuccess = () => resolve(request.result);
  });
  const tx = opened.transaction(drillsStoreName, "readwrite");
  const store = tx.objectStore(drillsStoreName);
  const [item] = result("d1").items;
  for (const [id, bad] of Object.entries({
    b1: { items: "none" },
    b2: { request: { kind: "levels" } },
    b3: { request: null },
    b4: { items: [{ ...item, before: null }] },
    b5: { items: [{ ...item, drilled: { speed: "fast", misses: 0 } }] },
    b6: { at: null },
  }))
    store.put({ ...result(id), ...bad, owner: "a" });
  await new Promise((resolve) => (tx.oncomplete = resolve));
  opened.close();
  equal((await rows(db)).length, 7);
  deepEqual(ids(await reload(db, "a")), ["d1"]);
});

test("the view is one object until it changes, and whoever listens hears of each change", async () => {
  const store = createDrillStore(new IDBFactory());
  let heard = 0;
  const stop = store.subscribe(() => heard++);
  equal(store.view("a"), store.view("a"));
  await store.load("a");
  equal(heard, 1);
  const kept = store.keep("a", result("d1"));
  deepEqual(ids(store.view("a").results), ["d1"], "there at once");
  await kept;
  const view = store.view("a");
  await store.load("a");
  equal(store.view("a"), view, "read again, and nothing new");
  equal(heard, 2);
  await store.keep("a", result("d1", { passed: false }));
  notEqual(store.view("a"), view);
  equal(heard, 3);
  stop();
  await store.forget("a");
  equal(heard, 3);
  ok(store.view("a").results.length === 0);
});
