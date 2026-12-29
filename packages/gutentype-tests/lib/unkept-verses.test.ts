/*
 * ISC-167, ISC-168 and ISC-172: no erase in the browser takes a verse the account does not have, unless the person was
 * told how many and chose it. The browser's own store and sync against the server's own handlers and tables.
 */
import { deepEqual, equal, notEqual, ok } from "node:assert/strict";
import { mock, test } from "node:test";
import { Application } from "@fastr/core";
import { loadBook, Pack } from "@gutentype/content";
import {
  compactVerse,
  createKeysStore,
  eraseKeys,
  keysAgreement,
  type KeysLedger,
  makeTypist,
  openKeys,
  score,
  scorePath,
  type ScoreResponse,
  settleKeys,
  syncKeys,
  type TypedVerse,
} from "@gutentype/engine";
import { saveKeys } from "@gutentype/server/lib/keys.ts";
import { keystrokesTable } from "@gutentype/server/lib/schema.ts";
import { IDBFactory, IDBObjectStore } from "fake-indexeddb";
import { Model } from "objection";
import { findUser, kMain, startApp, TestContext } from "./server-harness.ts";

const hour = 3_600_000;
const noon = Date.parse("2027-03-01T12:00:00Z");
mock.timers.enable({ apis: ["Date"], now: noon });

const context = new TestContext();
const john = (await loadBook(Pack.BSB, "john")).chapters[0];
const nothing = { unsent: 0, clock: 0, overlap: 0, text: 0, full: 0 };

/** A verse of John 1 by a made-up person, a minute after the one before it. */
const typed = (n: number, { from = noon - hour, wpm = 60, seed = n } = {}) =>
  makeTypist({ seed: seed + 1, wpm }).verse(
    { pack: "bsb", book: "john", chapter: 1, verse: 1 },
    john[0],
    from + n * 60_000,
  );
const many = (n: number, from?: number) =>
  Array.from({ length: n }, (_, i) => typed(i, { from }));

/** A signed-in person, and the network between the browser and the site. */
async function site(
  t: { after: (fn: () => void) => void },
  { agreed = true } = {},
) {
  mock.timers.setTime(noon);
  const request = startApp(context.get(Application, kMain));
  const user = await findUser("user1@keybr.com");
  await request.become(user.id!);
  const { id } = user.toDetails();
  const network = { down: false, puts: [] as number[] };
  const ask = async (path: string, init: RequestInit) => {
    if (network.down) throw new TypeError("Failed to fetch");
    const put = init.method === "PUT";
    let call = put ? request.PUT(path) : request.GET(path);
    for (const [name, value] of Object.entries(
      init.headers as Record<string, string>,
    )) {
      call = call.header(name, value);
    }
    const { status, body } = await (put
      ? call.send(init.body as string)
      : call.send());
    if (put) network.puts.push(status);
    const text = await body.text();
    return new Response(status === 204 ? null : text, { status });
  };
  const fetching = mock.method(globalThis, "fetch", ask);
  keysAgreement.forget(id);
  if (agreed) keysAgreement.give(id);
  t.after(() => {
    fetching.mock.restore();
    keysAgreement.forget(id);
  });
  const db = new IDBFactory();
  return {
    id,
    userId: user.id!,
    db,
    network,
    /** Another tab of the same browser, or the first. */
    tab: async () => {
      const store = createKeysStore(db);
      await openKeys({ id }, store);
      return store;
    },
    signIn: () => request.become(user.id!),
    signOut: () => request.become(null),
    /** What the server holds, by finish time. */
    kept: async () =>
      (
        await Model.knex()(keystrokesTable)
          .where({ user_id: user.id })
          .orderBy("finished_at")
          .pluck("finished_at")
      ).map(Number),
    score: async () =>
      (await (
        await ask(scorePath, { headers: { "X-Gutentype-Account": id } })
      ).json()) as ScoreResponse,
  };
}

async function type(store: KeysLedger, verses: readonly TypedVerse[]) {
  for (const verse of verses) store.record(verse);
  await store.settled();
}

const inBrowser = async (tab: () => Promise<KeysLedger>) =>
  (await tab()).getSnapshot().records.length;

test("two tabs, not agreed: the pressing tab counts what the other one typed, and erases nothing", async (t) => {
  const { id, tab, kept } = await site(t, { agreed: false });
  const pressing = await tab();
  const other = await tab();
  await type(other, many(3));
  deepEqual(await settleKeys(id, pressing), { ...nothing, unsent: 3 });
  // Also when the count is never asked for, as with an erase that is tried again later.
  deepEqual(await eraseKeys(id, pressing), { ...nothing, unsent: 3 });
  equal(pressing.getSnapshot().owner, id, "the page still shows the account");
  equal(pressing.getSnapshot().records.length, 3);
  equal(await inBrowser(tab), 3);
  deepEqual(await kept(), []);

  // One more in the other tab after the person was told of three.
  await type(other, [typed(3)]);
  deepEqual(await eraseKeys(id, pressing, 3), { ...nothing, unsent: 4 });
  equal(await inBrowser(tab), 4);
  equal(await eraseKeys(id, pressing, 4), true);
  equal(await inBrowser(tab), 0);
});

test("two tabs, agreed: what the other tab typed offline is sent by the pressing tab, then erased", async (t) => {
  const { id, tab, kept, network } = await site(t);
  const pressing = await tab();
  const other = await tab();
  await type(other, many(3));
  network.down = true;
  deepEqual(await settleKeys(id, pressing), { ...nothing, unsent: 3 });
  deepEqual(await eraseKeys(id, pressing), { ...nothing, unsent: 3 });
  network.down = false;
  equal(await settleKeys(id, pressing), "sent");
  equal((await kept()).length, 3);
  equal(await eraseKeys(id, pressing), true);
  equal(await inBrowser(async () => createKeysStore(null)), 0);
});

test("where the browser stores nothing, the verses of this tab alone are counted", async (t) => {
  const { id } = await site(t, { agreed: false });
  const store = createKeysStore(null);
  await openKeys({ id }, store);
  await type(store, many(2));
  deepEqual(await settleKeys(id, store), { ...nothing, unsent: 2 });
  deepEqual(await eraseKeys(id, store), { ...nothing, unsent: 2 });
  equal(store.getSnapshot().records.length, 2);
  equal(await eraseKeys(id, store, 2), true);
  equal(store.getSnapshot().records.length, 0);
});

test("a clock one hour fast: thirty verses stay, are counted, and are kept once their time has passed", async (t) => {
  const { id, tab, kept, network } = await site(t);
  const store = await tab();
  const verses = many(30, noon + hour);
  await type(store, verses);
  equal(await syncKeys(id, store), "synced");
  deepEqual(network.puts, [200]);
  deepEqual(await kept(), []);
  deepEqual(await settleKeys(id, store), { ...nothing, unsent: 30, clock: 30 });
  deepEqual(await eraseKeys(id, store), { ...nothing, unsent: 30, clock: 30 });
  deepEqual(await store.sendable(id), [], "the rank does not wait for them");
  equal(await inBrowser(tab), 30);

  // Half of them are in the past by now, or within the ten minutes.
  mock.timers.setTime(verses[14].finishedAt - 10 * 60_000);
  const later = await tab();
  equal((await kept()).length, 15);
  deepEqual(await later.missing(id), { ...nothing, unsent: 15, clock: 15 });
  mock.timers.setTime(verses[29].finishedAt);
  equal(await settleKeys(id, later), "sent");
  deepEqual(
    await kept(),
    verses.map(({ finishedAt }) => finishedAt),
  );
  equal(await eraseKeys(id, later), true);
});

test("an overlap refusal leaves the browser's score the account's, and is counted before an erase", async (t) => {
  const { id, tab, network, score: ranked } = await site(t);
  const first = many(30);
  const here = await tab();
  await type(here, first);
  equal(await syncKeys(id, here), "synced");
  // A second browser, offline since before the first one sent: slower typing at the same times.
  const second = createKeysStore(new IDBFactory());
  network.down = true;
  await openKeys({ id }, second);
  const clashing = many(5).map((_, i) => ({
    ...typed(i, { wpm: 30, seed: 90 + i }),
    finishedAt: first[i + 25].finishedAt + 1,
  }));
  await type(second, clashing);
  network.down = false;
  network.puts.length = 0;
  equal(await openKeys({ id }, second), "synced");
  deepEqual(network.puts, [200]);
  const all = [...first, ...clashing];
  notEqual(score(all).score, score(first).score, "they would have counted");
  const server = await ranked();
  const { score: local, keyboardVerses } = score(second.getSnapshot().records);
  equal(local, server.score);
  equal(keyboardVerses, server.keyboardVerses);
  equal(keyboardVerses, 30);
  await syncKeys(id, second);
  equal(network.puts.length, 1, "none is sent again");
  deepEqual(await settleKeys(id, second), { ...nothing, overlap: 5 });
  deepEqual(await eraseKeys(id, second, 4), { ...nothing, overlap: 5 });
  equal(await eraseKeys(id, second, 5), true);
});

test("ISC-168: a downloaded verse with the finish time of another one here does not count as that one", async (t) => {
  const { id, tab, kept, network } = await site(t);
  const [mine, theirs] = [
    typed(1),
    { ...typed(2), finishedAt: typed(1).finishedAt },
  ];
  const first = await tab();
  network.down = true;
  const second = createKeysStore(new IDBFactory());
  await openKeys({ id }, second);
  await type(second, [mine]);
  network.down = false;
  await type(first, [theirs]);
  equal(await syncKeys(id, first), "synced");
  // The second browser reads the account's record before it sends its own.
  equal(await syncKeys(id, second), "synced");
  deepEqual(await kept(), [theirs.finishedAt]);
  deepEqual(await settleKeys(id, second), { ...nothing, overlap: 1 });
  deepEqual(await eraseKeys(id, second), { ...nothing, overlap: 1 });
  equal(await settleKeys(id, first), "sent");
});

test("the refusal outlives a reload, and other wording is refused as text", async (t) => {
  const { id, tab, kept, network } = await site(t);
  const store = await tab();
  const old = makeTypist({ seed: 7, wpm: 60 }).verse(
    { pack: "bsb", book: "john", chapter: 1, verse: 1 },
    "An older wording of the same verse.",
    noon - 2 * hour,
  );
  await type(store, [old, typed(1)]);
  equal(await syncKeys(id, store), "synced");
  equal((await kept()).length, 1);
  const again = await tab();
  equal(network.puts.length, 1);
  equal(again.getSnapshot().records.length, 1, "it does not count here");
  deepEqual(await again.missing(id), { ...nothing, text: 1 });
  deepEqual(await eraseKeys(id, again), { ...nothing, text: 1 });
});

test("faster than a person can type: refused quietly, in the browser's view, and erased without a word", async (t) => {
  const { id, tab, kept, network } = await site(t);
  const store = await tab();
  await type(store, [typed(1), typed(2, { wpm: 400 })]);
  equal(await syncKeys(id, store), "synced");
  deepEqual(network.puts, [200]);
  equal((await kept()).length, 1);
  equal(store.getSnapshot().records.length, 2);
  equal(await settleKeys(id, store), "sent");
  equal(network.puts.length, 1);
  equal(await eraseKeys(id, store), true);
  // Nor is anyone asked about one that was never sent.
  network.down = true;
  const next = await tab();
  await type(next, [typed(3, { wpm: 400 })]);
  equal(await settleKeys(id, next), "sent");
});

test("an upload whose answer was lost is kept once and refused never", async (t) => {
  const { id, userId, tab, kept, network } = await site(t);
  const verses = many(3);
  const rows = verses.map(compactVerse);
  deepEqual(await saveKeys(userId, { pack: "bsb", rows }), { notKept: [] });
  const store = await tab();
  await type(store, [typed(5)]);
  // The same three again beside a new one, as a browser that never saw the answer sends them.
  deepEqual(
    await saveKeys(userId, {
      pack: "bsb",
      rows: [...rows, rows[0], compactVerse(typed(5))],
    }),
    { notKept: [] },
  );
  equal(await settleKeys(id, store), "sent");
  equal((await kept()).length, 4);
  deepEqual(network.puts, [204]);
});

test("ISC-172: an account keeps verses up to its ceiling and no further, and says which it did not", async (t) => {
  const { userId, kept, score: ranked } = await site(t);
  const db = Model.knex();
  const save = (verses: readonly TypedVerse[]) =>
    saveKeys(userId, { pack: "bsb", rows: verses.map(compactVerse) }, db, 28);
  const verses = many(32);
  deepEqual(await save(verses.slice(0, 26)), { notKept: [] });
  const refused = verses.slice(28, 31).map(({ finishedAt }) => ({
    finishedAt,
    reason: "full",
  }));
  deepEqual(await save(verses.slice(26, 31)), { notKept: refused });
  equal((await kept()).length, 28);
  // Full: a back-dated one is not kept either, and one the account has already is still no refusal.
  const early = typed(0, { from: noon - 5 * hour });
  deepEqual(await save([early, verses[3]]), {
    notKept: [{ finishedAt: early.finishedAt, reason: "full" }],
  });
  const server = await ranked();
  equal(server.keyboardVerses, 28);
  equal(server.score, score(verses.slice(0, 28)).score);
  ok(server.score != null);
});

/** Finishes verses in a tab left open, whose view changes hands once it finds the account gone. */
async function typeLate(store: KeysLedger, verses: readonly TypedVerse[]) {
  await type(store, verses);
  await store.settled();
}

/** Every row of the browser, whoever's it is. */
async function rows(db: IDBFactory) {
  const { promise, resolve, reject } =
    Promise.withResolvers<{ owner: string | number; finishedAt: number }[]>();
  const opening = db.open("gutentype-keystrokes");
  opening.onerror = () => reject(opening.error);
  opening.onsuccess = () => {
    const request = opening.result
      .transaction("verses")
      .objectStore("verses")
      .getAll();
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      opening.result.close();
      resolve(request.result);
    };
  };
  return promise;
}

const finishes = (verses: readonly { readonly finishedAt: number }[]) =>
  verses.map(({ finishedAt }) => finishedAt);

test("ISC-168: verses finished in a tab left open after a sign-out in another are kept as signed-out ones", async (t) => {
  const { id, db, tab, kept, signIn, signOut } = await site(t);
  const pressing = await tab();
  const left = await tab();
  await type(pressing, [typed(0)]);
  equal(await settleKeys(id, pressing), "sent");
  equal(await eraseKeys(id, pressing), true);
  await signOut();
  const verses = [typed(1), typed(2), typed(3)];
  for (const [i, verse] of verses.entries()) {
    await typeLate(left, [verse]);
    equal(left.getSnapshot().owner, null);
    deepEqual(
      finishes(left.getSnapshot().records),
      finishes(verses.slice(0, i + 1)),
    );
  }
  deepEqual(
    (await rows(db)).map(({ owner, finishedAt }) => [owner, finishedAt]),
    verses.map(({ finishedAt }) => [0, finishedAt]),
    "nothing is written under the erased account's id",
  );
  await signIn();
  await tab();
  deepEqual(await kept(), finishes([typed(0), ...verses]));
});

test("ISC-168: two verses finished at once in a left-open tab are both kept", async (t) => {
  const { id, tab, kept } = await site(t);
  const pressing = await tab();
  const left = await tab();
  equal(await eraseKeys(id, pressing), true);
  const verses = [typed(1), typed(2)];
  await typeLate(left, verses);
  deepEqual(finishes(left.getSnapshot().records), finishes(verses));
  await tab();
  deepEqual(await kept(), finishes(verses));
});

test("ISC-168: after a sign-out and a sign-in as the same account in another tab, the left-open tab loses none", async (t) => {
  const { id, tab, kept, signIn, signOut } = await site(t);
  const pressing = await tab();
  const left = await tab();
  equal(await eraseKeys(id, pressing), true);
  await signOut();
  await openKeys(null, pressing);
  await signIn();
  await openKeys({ id }, pressing);
  const verses = [typed(1), typed(2)];
  for (const verse of verses) await typeLate(left, [verse]);
  const next = await tab();
  deepEqual(await kept(), finishes(verses));
  deepEqual(finishes(next.getSnapshot().records), finishes(verses));
});

test("ISC-167, ISC-168: the same for an account that never agreed: its erased rows stay gone, the new verse is held and not sent", async (t) => {
  const { id, db, tab, kept, network } = await site(t, { agreed: false });
  const pressing = await tab();
  const left = await tab();
  await type(left, [typed(0)]);
  equal(await eraseKeys(id, pressing, 1), true);
  await typeLate(left, [typed(1), typed(2)]);
  deepEqual(
    (await rows(db)).map(({ owner, finishedAt }) => [owner, finishedAt]),
    [typed(1), typed(2)].map(({ finishedAt }) => [0, finishedAt]),
  );
  const next = await tab();
  deepEqual(
    finishes(next.getSnapshot().records),
    finishes([typed(1), typed(2)]),
  );
  deepEqual(await next.unsent(id), []);
  deepEqual(network.puts, []);
  deepEqual(await kept(), []);
});

test("ISC-168: where the browser refuses that row, the tab still has the verse and gives it to the next account", async (t) => {
  const { id, tab, kept } = await site(t);
  const pressing = await tab();
  const left = await tab();
  equal(await eraseKeys(id, pressing), true);
  const full = mock.method(IDBObjectStore.prototype, "put", () => {
    throw new DOMException("full", "QuotaExceededError");
  });
  t.after(() => full.mock.restore());
  await typeLate(left, [typed(1)]);
  full.mock.restore();
  deepEqual(finishes(left.getSnapshot().records), [typed(1).finishedAt]);
  equal(await openKeys({ id }, left), "synced");
  deepEqual(await kept(), [typed(1).finishedAt]);
});
