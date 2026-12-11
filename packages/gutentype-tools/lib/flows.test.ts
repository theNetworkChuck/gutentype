import { test } from "node:test";
import { deepEqual, equal, isTrue, rejects, throws } from "rich-assert";
import { flows, wantedFlows } from "./flows.ts";
import { flowsPage } from "./flows-page.ts";
import { makeSeed, seedExpression } from "./seed.ts";

test("every flow has a capture name of its own", () => {
  const ids = flows.map(({ id }) => id);
  deepEqual([...new Set(ids)], ids);
  isTrue(ids.every((id) => /^[a-z0-9-]+$/.test(id)));
});

test("the page lists every flow", () => {
  const page = flowsPage(flows);
  isTrue(
    flows.every(({ id, proof }) => page.includes(id) && page.includes(proof)),
  );
});

test("only Keybr's theme menus leave", () => {
  deepEqual(
    flows.filter(({ leaves }) => leaves).map(({ id }) => id),
    ["theme-menu", "site-font-menu"],
  );
});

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

test("the flows asked for", () => {
  const ids = (options: Parameters<typeof wantedFlows>[0]) =>
    wantedFlows(options).map(({ id }) => id);
  deepEqual(
    ids({ only: [], after: false }),
    flows.map(({ id }) => id),
  );
  deepEqual(
    ids({ only: [], after: true }),
    flows.filter(({ leaves }) => !leaves).map(({ id }) => id),
  );
  deepEqual(ids({ only: ["locale"], after: true }), ["locale"]);
  deepEqual(ids({ only: ["theme-menu"], after: false }), ["theme-menu"]);
});

test("a flow the redesign removed is refused, not run", () => {
  throws(
    () => wantedFlows({ only: ["theme-menu"], after: true }),
    /The redesign removed theme-menu/,
  );
  throws(
    () => wantedFlows({ only: ["locale", "site-font-menu"], after: true }),
    /The redesign removed site-font-menu/,
  );
});

test("a flow nobody knows is refused", () => {
  throws(
    () => wantedFlows({ only: ["nope"], after: false }),
    /No such flow: nope/,
  );
});

/** As much of a browser's IndexedDB as the seed asks for. */
function fakeIndexedDb(stored: Record<string, unknown[]>) {
  const ask = (done: (request: any) => void) => {
    const request: any = {};
    queueMicrotask(() => done(request));
    return request;
  };
  return {
    stored,
    open: (name: string) =>
      ask((request) => {
        request.result = {
          close: () => {},
          objectStoreNames: { contains: () => name in stored },
          createObjectStore: () => {
            stored[name] = [];
          },
          transaction: () => {
            const tx: any = {
              objectStore: () => ({
                put: (row: unknown) => stored[name].push(row),
                count: () =>
                  ask((count) => {
                    count.result = stored[name].length;
                    count.onsuccess?.();
                  }),
              }),
            };
            setImmediate(() => tx.oncomplete?.());
            return tx;
          },
        };
        if (!(name in stored)) {
          request.onupgradeneeded?.();
        }
        request.onsuccess?.();
      }),
  };
}

const seedInto = (
  db: ReturnType<typeof fakeIndexedDb>,
  ...args: Parameters<typeof seedExpression>
): Promise<boolean> =>
  new Function("indexedDB", `return ${seedExpression(...args)}`)(db);

test("the seed goes into an empty browser", async () => {
  const seed = makeSeed(0);
  const db = fakeIndexedDb({});
  equal(await seedInto(db, seed), true);
  equal(db.stored["gutentype-read"].length, seed.read.length);
  equal(db.stored["history"].length, seed.lessons.length);
});

test("the seed leaves a browser that has a history alone", async () => {
  for (const stored of [
    { "gutentype-read": [{}, {}] },
    { history: [{}] },
    { "gutentype-read": [{}], "history": [{}, {}, {}] },
  ] as Record<string, unknown[]>[]) {
    const db = fakeIndexedDb(structuredClone(stored));
    await rejects(() => seedInto(db, makeSeed(0)), /already has/);
    deepEqual(
      Object.fromEntries(
        Object.entries(db.stored).filter(([, rows]) => rows.length > 0),
      ),
      stored,
    );
  }
});

test("the seed goes over a history when told to", async () => {
  const seed = makeSeed(0);
  const db = fakeIndexedDb({ history: [{}] });
  equal(await seedInto(db, seed, { overHistory: true }), true);
  equal(db.stored["history"].length, seed.lessons.length + 1);
});
