/*
 * ISC-163 and ISC-167, whose verses are the ones typed signed out: held for the account that signs in next, moved and
 * sent when that account agrees, and never anyone else's. The browser's own store against the server's own handlers.
 */
import { deepEqual, equal } from "node:assert/strict";
import { mock, test } from "node:test";
import { Application } from "@fastr/core";
import { loadBook, Pack } from "@gutentype/content";
import {
  agreeToKeys,
  createKeysStore,
  eraseKeys,
  keysAgreement,
  type KeysLedger,
  type KeysStore,
  makeTypist,
  openKeys,
  settleKeys,
  syncKeys,
} from "@gutentype/engine";
import { IDBFactory } from "fake-indexeddb";
import { Model } from "objection";
import { findUser, kMain, startApp, TestContext } from "./server-harness.ts";

mock.timers.enable({ apis: ["Date"], now: Date.parse("2027-03-01T12:00:00Z") });

const context = new TestContext();

const typist = makeTypist({ seed: 168 });
const john = (await loadBook(Pack.BSB, "john")).chapters[0];
/** A verse of John 1, typed by a made-up person: verse 2 a minute after verse 1. */
const typed = (verse: number) =>
  typist.verse(
    { pack: "bsb", book: "john", chapter: 1, verse },
    john[verse - 1],
    Date.now() - 3_600_000 + verse * 60_000,
  );

/** The site: who is signed in, and every upload it was sent. */
async function site(t: { after: (fn: () => void) => void }) {
  const request = startApp(context.get(Application, kMain));
  const uploads: string[] = [];
  const network = { down: false };
  const fetching = mock.method(
    globalThis,
    "fetch",
    async (path: string, init: RequestInit) => {
      if (network.down) throw new TypeError("Failed to fetch");
      const put = init.method === "PUT";
      if (put) uploads.push(String(init.body));
      let call = put ? request.PUT(path) : request.GET(path);
      const headers = init.headers as Record<string, string>;
      for (const [name, value] of Object.entries(headers)) {
        call = call.header(name, value);
      }
      const { status, body } = await (put
        ? call.send(init.body as string)
        : call.send());
      const text = await body.text();
      return new Response(status === 204 ? null : text, { status });
    },
  );
  const person = async (email: string) => {
    const user = await findUser(email);
    const { id } = user.toDetails();
    keysAgreement.forget(id);
    t.after(() => keysAgreement.forget(id));
    return {
      id,
      signIn: () => request.become(user.id!),
      /** The verses the server holds for this account. */
      stored: async (): Promise<number[]> =>
        await Model.knex()("gutentype_keystrokes")
          .where({ user_id: user.id })
          .orderBy("finished_at")
          .pluck("verse"),
    };
  };
  t.after(() => fetching.mock.restore());
  return {
    uploads,
    network,
    a: await person("user1@keybr.com"),
    b: await person("user2@keybr.com"),
    signedOut: () => request.become(null),
  };
}

/** One browser. Every page has a store of its own over the same database. */
function browser(db: IDBFactory | null = new IDBFactory()) {
  return async (account: { readonly id: string } | null) => {
    const store = createKeysStore(db);
    const result = await openKeys(account && { id: account.id }, store);
    return { store, result };
  };
}

/** What the Sign out button does with the keystrokes. */
async function signOut({ id }: { readonly id: string }, store: KeysLedger) {
  const settled = await settleKeys(id, store);
  if (settled === "sent") equal(await eraseKeys(id, store), true);
  return settled;
}

const verses = (store: KeysStore) =>
  store.getSnapshot().records.map(({ verse }) => verse);

async function type(store: KeysStore, ...numbers: readonly number[]) {
  for (const n of numbers) store.record(typed(n));
  await store.settled();
}

test("signed in and not yet agreed, verses typed signed out still count here and none is sent", async (t) => {
  const { a, uploads } = await site(t);
  const open = browser();
  await type((await open(null)).store, 1, 2);
  await a.signIn();
  for (let visit = 0; visit < 2; visit++) {
    const { store, result } = await open(a);
    equal(result, "consent-required");
    deepEqual(verses(store), [1, 2]);
    deepEqual(await store.unsent(a.id), []);
    equal(await syncKeys(a.id, store), "consent-required");
  }
  const { store } = await open(a);
  await type(store, 3);
  deepEqual(verses(store), [1, 2, 3]);
  deepEqual(uploads, []);
  deepEqual(await a.stored(), []);
});

test("an account that agreed on the sign-in form has them as it arrives", async (t) => {
  const { a } = await site(t);
  const open = browser();
  await type((await open(null)).store, 1, 2);
  await a.signIn();
  keysAgreement.give(a.id);
  const { store, result } = await open(a);
  equal(result, "synced");
  deepEqual(verses(store), [1, 2]);
  deepEqual(await a.stored(), [1, 2]);
});

test("I agree moves them and sends them in the same call", async (t) => {
  const { a, uploads } = await site(t);
  const open = browser();
  await type((await open(null)).store, 1, 2);
  await a.signIn();
  const { store } = await open(a);
  await type(store, 3);
  const seen = new Set<string>();
  store.subscribe(() => seen.add(verses(store).join()));
  equal(await agreeToKeys(a.id, store), "synced");
  deepEqual([...seen], ["1,2,3"], "none leaves the view meanwhile");
  deepEqual(await a.stored(), [1, 2, 3]);
  equal(uploads.length, 1);
  deepEqual(verses(store), [1, 2, 3]);
  deepEqual(await store.unsent(a.id), []);
  // They are the account's now, not a guest's.
  deepEqual(verses((await open(null)).store), []);
});

test("I agree before the page has opened the record still moves and sends them", async (t) => {
  const { a } = await site(t);
  const db = new IDBFactory();
  await type(createKeysStore(db), 1, 2);
  await a.signIn();
  equal(await agreeToKeys(a.id, createKeysStore(db)), "synced");
  deepEqual(await a.stored(), [1, 2]);
});

test("I agree without a connection does not say synced, and the next call sends them", async (t) => {
  const { a, network } = await site(t);
  const open = browser();
  await type((await open(null)).store, 1, 2);
  await a.signIn();
  const { store } = await open(a);
  network.down = true;
  equal(await agreeToKeys(a.id, store), "unavailable");
  equal((await store.unsent(a.id)).length, 2);
  network.down = false;
  equal(await syncKeys(a.id, store), "synced");
  deepEqual(await a.stored(), [1, 2]);
});

test("I agree where the browser refuses the move does not say synced, and the next page sends them", async (t) => {
  const { a } = await site(t);
  const db = new IDBFactory();
  await type(createKeysStore(db), 1, 2);
  await a.signIn();
  const store = createKeysStore(db);
  equal(await openKeys(a, store), "consent-required");
  const blocked = t.mock.method(db, "open", () => {
    throw new Error("blocked");
  });
  equal(await agreeToKeys(a.id, store), "unavailable");
  blocked.mock.restore();
  equal(await openKeys(a, createKeysStore(db)), "synced");
  deepEqual(await a.stored(), [1, 2]);
});

test("signing out without agreeing keeps them for that account, which has them once it is back and agrees", async (t) => {
  const { a, uploads, signedOut } = await site(t);
  const open = browser();
  await type((await open(null)).store, 1, 2);
  await a.signIn();
  // Nothing would be lost, so the button asks nothing.
  equal(await signOut(a, (await open(a)).store), "sent");
  await signedOut();
  await open(null);

  await a.signIn();
  const { store, result } = await open(a);
  equal(result, "consent-required");
  deepEqual(verses(store), [1, 2]);
  deepEqual(uploads, []);
  equal(await agreeToKeys(a.id, store), "synced");
  deepEqual(await a.stored(), [1, 2]);
});

test("another account never sees or gets them, before it agrees or after", async (t) => {
  const { a, b, signedOut } = await site(t);
  const open = browser();
  await type((await open(null)).store, 1, 2);
  await a.signIn();
  equal(await signOut(a, (await open(a)).store), "sent");
  await signedOut();
  await open(null);

  await b.signIn();
  const { store } = await open(b);
  deepEqual(verses(store), []);
  equal(await agreeToKeys(b.id, store), "synced");
  deepEqual(verses(store), []);
  deepEqual(verses((await open(b)).store), []);
  deepEqual(await b.stored(), []);
  equal(await signOut(b, store), "sent");

  await a.signIn();
  equal(await agreeToKeys(a.id, (await open(a)).store), "synced");
  deepEqual(await a.stored(), [1, 2]);
});

for (const storage of ["IndexedDB", "temporary"] as const) {
  test(`${storage}: signed out again, the next person at the browser sees none of the verses held for an account`, async (t) => {
    const { a, signedOut } = await site(t);
    const db = storage === "IndexedDB" ? new IDBFactory() : null;
    const open = browser(db);
    const page = (await open(null)).store;
    await type(page, 1, 2);
    await a.signIn();
    equal(await openKeys(a, page), "consent-required");
    deepEqual(verses(page), [1, 2]);
    equal(await signOut(a, page), "sent");
    await signedOut();
    await openKeys(null, page);
    deepEqual(verses(page), []);
    await type(page, 3);
    deepEqual(verses(page), [3]);
    if (db != null) deepEqual(verses((await open(null)).store), [3]);

    await a.signIn();
    await openKeys(a, page);
    deepEqual(verses(page), [1, 2, 3]);
  });
}

/** Another verse with this one's finish time, as after a clock that was set back. */
const at = (time: number, verse: number) => ({
  ...typed(verse),
  finishedAt: typed(time).finishedAt,
});

test("a verse typed signed out never takes the place of one held for an account with the same finish time", async (t) => {
  const { a, signedOut } = await site(t);
  const open = browser();
  await type((await open(null)).store, 1);
  await a.signIn();
  equal(await signOut(a, (await open(a)).store), "sent");
  await signedOut();
  const guest = (await open(null)).store;
  guest.record(at(1, 2));
  await guest.settled();
  deepEqual(verses(guest), [2]);
  await a.signIn();
  deepEqual(verses((await open(a)).store), [1]);
});

test("a verse typed signed out never takes the place of the account's own with the same finish time", async (t) => {
  const { a, network, signedOut } = await site(t);
  const open = browser();
  await a.signIn();
  await type((await open(a)).store, 1);
  await signedOut(); // The session ran out, so nothing was erased.
  const guest = (await open(null)).store;
  guest.record(at(1, 2));
  await guest.settled();
  await a.signIn();
  network.down = true;
  const { store } = await open(a);
  deepEqual(verses(store), [1]);
  equal(await agreeToKeys(a.id, store), "unavailable");
  deepEqual(verses(store), [1]);
  network.down = false;
  equal(await syncKeys(a.id, store), "synced");
  deepEqual(await a.stored(), [1]);
  equal(await signOut(a, store), "sent");

  // The other one is still held for the account, and is counted once the server has refused it.
  await signedOut();
  deepEqual(verses((await open(null)).store), []);
  await a.signIn();
  equal((await (await open(a)).store.missing(a.id)).overlap, 1);
  deepEqual(await a.stored(), [1]);
});

test("verses typed after a sign-out are held for whoever signs in next, and only those", async (t) => {
  const { a, b, signedOut } = await site(t);
  const open = browser();
  await type((await open(null)).store, 1, 2);
  await a.signIn();
  equal(await signOut(a, (await open(a)).store), "sent");
  await signedOut();
  await type((await open(null)).store, 3, 4);

  await b.signIn();
  const { store } = await open(b);
  deepEqual(verses(store), [3, 4]);
  await a.signIn();
  deepEqual(verses((await open(a)).store), [1, 2]);
  await b.signIn();
  equal(await agreeToKeys(b.id, store), "synced");
  await a.signIn();
  equal(await agreeToKeys(a.id, (await open(a)).store), "synced");
  deepEqual(await b.stored(), [3, 4]);
  deepEqual(await a.stored(), [1, 2]);
});

test("I agree, then Sign out in the same visit: the server has them, and so does a second browser", async (t) => {
  const { a, signedOut } = await site(t);
  const open = browser();
  await type((await open(null)).store, 1, 2);
  await a.signIn();
  const { store } = await open(a);
  void agreeToKeys(a.id, store); // The page does not wait for it.
  equal(await signOut(a, store), "sent");
  deepEqual(await a.stored(), [1, 2]);
  await signedOut();
  deepEqual(verses((await open(null)).store), []);

  keysAgreement.forget(a.id); // The second browser has no mark.
  await a.signIn();
  const second = await browser()(a);
  equal(second.result, "synced");
  deepEqual(verses(second.store), [1, 2]);
});

test("a second browser of an account that agreed elsewhere sends what was typed in it signed out", async (t) => {
  const { a } = await site(t);
  await a.signIn();
  const first = (await browser()(a)).store;
  await type(first, 1);
  equal(await agreeToKeys(a.id, first), "synced");

  keysAgreement.forget(a.id);
  const open = browser();
  await type((await open(null)).store, 2);
  const { store, result } = await open(a);
  equal(result, "synced");
  deepEqual(verses(store), [1, 2]);
  deepEqual(await store.unsent(a.id), []);
  deepEqual(await a.stored(), [1, 2]);
});
