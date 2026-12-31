/// <reference lib="dom" />
import { test } from "node:test";
import { deepEqual, equal, isTrue, rejects } from "rich-assert";
import { makeSeed, seedExpression } from "./seed.ts";

test("the seed is the same history every time", () => {
  const now = Date.UTC(2026, 11, 10, 12);
  const seed = makeSeed(now);
  deepEqual(seed, makeSeed(now));
  const count = (book: string, chapter: number) =>
    seed.read.filter((row) => row.book === book && row.chapter === chapter)
      .length;
  equal(count("john", 1), 51);
  equal(count("john", 5), 2);
  equal(count("3-john", 1), 14);
  equal(seed.lessons.length, 30);
  isTrue([...seed.read, ...seed.lessons].every(({ ts }) => ts < now));
  isTrue(seed.read.every(({ accuracy }) => accuracy > 0 && accuracy <= 1));
  isTrue(
    seed.lessons.every(
      ({ n, t, e }) => n > 0 && Number.isSafeInteger(t) && e < n,
    ),
  );
});

test("the seed is an expression a page can run", () => {
  isTrue(
    new Function(`return ${seedExpression(makeSeed(0))}`) instanceof Function,
  );
});

// The two stores as the app makes them; the test environment has a whole IndexedDB.
const stores = {
  read: [
    "gutentype-read-owned",
    "rows",
    { keyPath: ["owner", "pack", "book", "chapter", "verse"] },
  ],
  lessons: ["history", "history", { autoIncrement: true }],
} as const;

type Store = keyof typeof stores;

function open(factory: IDBFactory, which: Store): Promise<IDBDatabase> {
  const [name, store, options] = stores[which];
  return new Promise((resolve, reject) => {
    const request = factory.open(name, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(store, options as any);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function put(factory: IDBFactory, which: Store, row: unknown) {
  const db = await open(factory, which);
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(stores[which][1], "readwrite");
    tx.objectStore(stores[which][1]).put(row);
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
  db.close();
}

async function rows(factory: IDBFactory, which: Store): Promise<any[]> {
  const db = await open(factory, which);
  const all = await new Promise<any[]>((resolve) => {
    const tx = db.transaction(stores[which][1], "readonly");
    const request = tx.objectStore(stores[which][1]).getAll();
    tx.oncomplete = () => resolve(request.result);
  });
  db.close();
  return all;
}

const seedInto = (
  factory: IDBFactory,
  ...args: Parameters<typeof seedExpression>
): Promise<boolean> =>
  new Function("indexedDB", `return ${seedExpression(...args)}`)(factory);

const seed = makeSeed(0);
const john = {
  owner: 0,
  pack: "bsb",
  book: "john",
  chapter: 1,
  verse: 1,
  mine: true,
};
const lesson = { mine: true };

test("the seed goes into an empty browser", async () => {
  const factory = new IDBFactory();
  equal(await seedInto(factory, seed), true);
  equal((await rows(factory, "read")).length, seed.read.length);
  equal((await rows(factory, "lessons")).length, seed.lessons.length);
});

test("the seed leaves a browser that has a history alone", async () => {
  for (const [read, lessons] of [
    [[john, { ...john, verse: 2 }], []],
    [[], [lesson]],
    [[john], [lesson, lesson, lesson]],
  ]) {
    const factory = new IDBFactory();
    for (const row of read) await put(factory, "read", row);
    for (const row of lessons) await put(factory, "lessons", row);
    await rejects(
      () => seedInto(factory, seed),
      new RegExp(
        `has ${read.length} typed verses and ${lessons.length} lessons`,
      ),
    );
    deepEqual(await rows(factory, "read"), read);
    deepEqual(await rows(factory, "lessons"), lessons);
  }
});

test("the seed goes over a history when told to", async () => {
  const factory = new IDBFactory();
  await put(factory, "lessons", lesson);
  equal(await seedInto(factory, seed, { overHistory: true }), true);
  equal((await rows(factory, "lessons")).length, seed.lessons.length + 1);
});

test("what another tab saves while the seed goes in is never lost", async () => {
  let seeded = 0;
  let refused = 0;
  for (const which of ["read", "lessons"] as const) {
    const mine = which === "read" ? john : lesson;
    for (let turns = 0; turns < 40; turns++) {
      const factory = new IDBFactory();
      const seeding = seedInto(factory, seed).then(
        () => (seeded += 1),
        () => (refused += 1),
      );
      for (let i = 0; i < turns; i++) {
        await new Promise((resolve) => setImmediate(resolve));
      }
      await put(factory, which, mine);
      await seeding;
      const all = [
        ...(await rows(factory, "read")),
        ...(await rows(factory, "lessons")),
      ];
      equal(all.filter((row) => row.mine).length, 1, `${which}, ${turns}`);
      // All of the seed or none of it.
      isTrue(
        all.length === 1 ||
          all.length >= seed.read.length + seed.lessons.length,
        `${which}, ${turns}: ${all.length} rows`,
      );
    }
  }
  isTrue(seeded > 0 && refused > 0, `${seeded} went in, ${refused} did not`);
});

test("a database that cannot be written to leaves the other one empty", async () => {
  const factory = new IDBFactory();
  const db = await new Promise<IDBDatabase>((resolve) => {
    const request = factory.open("history", 1); // With no store in it.
    request.onsuccess = () => resolve(request.result);
  });
  db.close();
  await rejects(() => seedInto(factory, seed));
  deepEqual(await rows(factory, "read"), []);
});

test("a row that cannot be written leaves both databases empty", async () => {
  const bad = { ...seed.read[0], chapter: NaN }; // It has no key.
  for (const read of [[bad], [...seed.read, bad], [bad, ...seed.read]]) {
    const factory = new IDBFactory();
    await rejects(() => seedInto(factory, { ...seed, read }));
    deepEqual(await rows(factory, "read"), []);
    deepEqual(await rows(factory, "lessons"), []);
    equal(await seedInto(factory, seed), true);
  }
});

test("a seed with nothing for one of the two databases", async () => {
  const factory = new IDBFactory();
  equal(await seedInto(factory, { ...seed, lessons: [] }), true);
  equal((await rows(factory, "read")).length, seed.read.length);
  deepEqual(await rows(factory, "lessons"), []);
});
