import { deepStrictEqual, equal, ok, rejects } from "node:assert/strict";
import { test } from "node:test";
import { createKeysStore, keysDbName, makeTypist } from "@gutentype/engine";
import { IDBFactory } from "fake-indexeddb";

const typist = makeTypist({ seed: 149, missRate: 0.1 });
const ref = { pack: "bsb", book: "john", chapter: 1, verse: 1 };
const first = typist.verse(ref, "A line of text.", 10000);
const repeat = typist.verse(ref, "A line of text.", 20000, true);
const other = typist.verse({ ...ref, pack: "kjv" }, "Another line.", 30000);

test("ISC-168: another tab cannot restore an erased account with an old response", async () => {
  const db = new IDBFactory();
  const stale = createKeysStore(db);
  await stale.setOwner("a");
  stale.record(first);
  await stale.settled();
  const next = createKeysStore(db);
  await next.clear("a");
  await next.setOwner("a");
  await stale.markSent("a", [first]);
  await stale.merge("a", [other]);
  const after = createKeysStore(db);
  await after.setOwner("a");
  deepStrictEqual(after.getSnapshot().records, []);
});

test("ISC-168: a refused erase is reported, while the page hides the account immediately", async (t) => {
  const db = new IDBFactory();
  const page = createKeysStore(db);
  await page.setOwner("a");
  page.record(first);
  await page.settled();
  t.mock.method(db, "open", () => {
    throw new Error("blocked");
  });
  const clear = page.clear("a");
  deepStrictEqual(page.getSnapshot().records, []);
  await rejects(clear);
  await page.settled();
  equal(page.getSnapshot().temporary, true);
});

test("ISC-149: finishes during load are visible immediately and survive a new page", async () => {
  const db = new IDBFactory();
  const page = createKeysStore(db);
  equal(page.getSnapshot().pending, true);
  const changes: number[] = [];
  const off = page.subscribe(() =>
    changes.push(page.getSnapshot().records.length),
  );
  const loading = page.load();
  page.record(first);
  deepStrictEqual(page.getSnapshot().records, [first]);
  await loading;
  off();
  const count = changes.length;
  ok(count > 0);
  page.record(repeat);
  equal(changes.length, count);
  await page.settled();
  deepStrictEqual(
    (await db.databases()).map(({ name }) => name),
    [keysDbName],
  );

  const next = createKeysStore(db);
  next.record(other);
  await next.settled();
  const snapshot = next.getSnapshot();
  equal(next.getSnapshot(), snapshot);
  deepStrictEqual(snapshot, {
    owner: null,
    pending: false,
    temporary: false,
    records: [first, repeat, other],
  });
  deepStrictEqual(await next.unsent("someone"), []);
});

test("ISC-167: one account claims guest finishes, sync acknowledgements survive reload", async () => {
  const db = new IDBFactory();
  const page = createKeysStore(db);
  await page.load();
  page.record(first);
  page.record(repeat);
  await page.setOwner("a");
  deepStrictEqual(await page.unsent("a"), [first, repeat]);
  const batch = await page.unsent("a");
  page.record(other);
  await page.markSent("a", batch);
  deepStrictEqual(await page.unsent("a"), [other]);

  const guest = createKeysStore(db);
  await guest.load();
  deepStrictEqual(guest.getSnapshot().records, []);
  await guest.setOwner("a");
  deepStrictEqual(guest.getSnapshot().records, [first, repeat, other]);
  deepStrictEqual(await guest.unsent("a"), [other]);
  await guest.merge("a", [first, other, other]);
  const reopened = createKeysStore(db);
  await reopened.setOwner("a");
  deepStrictEqual(reopened.getSnapshot().records, [first, repeat, other]);
  deepStrictEqual(await reopened.unsent("a"), []);
});

test("ISC-167, ISC-168: switching owners, stale replies and deletion never mix accounts", async () => {
  const db = new IDBFactory();
  const page = createKeysStore(db);
  await page.setOwner("a");
  page.record(first);
  const binding = page.setOwner("b");
  deepStrictEqual(page.getSnapshot().records, []);
  page.record(repeat);
  await binding;
  await page.merge("a", [other]);
  await page.markSent("a", [repeat]);
  deepStrictEqual(await page.unsent("a"), []);
  deepStrictEqual(await page.unsent("b"), [repeat]);
  await page.merge("b", [other]);
  deepStrictEqual(page.getSnapshot().records, [repeat, other]);
  await page.clear("a");
  deepStrictEqual(page.getSnapshot().records, [repeat, other]);
  await page.clear("b");
  await page.merge("b", [first]);
  deepStrictEqual(page.getSnapshot().records, []);
  for (const owner of [null, "a", "b"]) {
    const next = createKeysStore(db);
    await next.setOwner(owner);
    deepStrictEqual(next.getSnapshot().records, []);
  }
});

test("ISC-149: two open pages append independently, only one can claim the guest rows", async () => {
  const db = new IDBFactory();
  const a = createKeysStore(db);
  const b = createKeysStore(db);
  await Promise.all([a.load(), b.load()]);
  a.record(first);
  b.record(repeat);
  await Promise.all([a.settled(), b.settled()]);
  await Promise.all([a.setOwner("a"), b.setOwner("b")]);
  const counts = [a, b].map((page) => page.getSnapshot().records.length);
  deepStrictEqual(counts.sort(), [0, 2]);
});

test("ISC-149: denied storage keeps a temporary record and a scoped upload queue", async () => {
  const page = createKeysStore(null);
  await page.load();
  equal(page.getSnapshot().temporary, true);
  page.record(first);
  await page.setOwner("a");
  deepStrictEqual(await page.unsent("a"), [first]);
  await page.setOwner(null);
  deepStrictEqual(page.getSnapshot().records, []);
  await page.setOwner("b");
  deepStrictEqual(await page.unsent("b"), []);
  await page.merge("b", [repeat]);
  deepStrictEqual(await page.unsent("b"), []);
  await page.clear("b");
  deepStrictEqual(page.getSnapshot().records, []);
});
