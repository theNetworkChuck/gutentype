/*
 * ISC-205: two people on one browser. A verse typed while one account is signed in is that account's: no other account
 * and nobody signed out sees it, sends it or changes it. The browser's own store against the server's own handlers.
 */
import { afterEach, beforeEach, mock, test } from "node:test";
import { Application } from "@fastr/core";
import { accountHeader, privacyCopy } from "@gutentype/content";
import { Model } from "objection";
import { deepEqual, equal, isTrue } from "rich-assert";
import { read, type VerseRow } from "./read-lane.ts";
import { findUser, kMain, startApp, TestContext } from "./server-harness.ts";

const context = new TestContext();

const row = (verse: number, ts: number, more: Partial<VerseRow> = {}) => ({
  pack: "bsb",
  book: "john",
  chapter: 1,
  verse,
  speed: 200,
  accuracy: 0.95,
  ts,
  ...more,
});

const verses = (rows: readonly VerseRow[]) =>
  rows.map(({ verse }) => verse).sort((a, b) => a - b);

const page = globalThis as { __PAGE_DATA__?: unknown };

/** Everything the browser has is gone: a new browser. */
async function newBrowser() {
  delete page.__PAGE_DATA__;
  localStorage.clear();
  for (const { name } of await indexedDB.databases()) {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.deleteDatabase(name!);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error(`${name} is still open`));
    });
  }
}

beforeEach(newBrowser);
afterEach(newBrowser);

/** The site in one browser: one session at a time, and a page is made for whoever has it. */
function browser(t: { after: (fn: () => void) => void }) {
  let request = startApp(context.get(Application, kMain));
  const network = { down: false, refusesPuts: false };
  const fetching = mock.method(
    globalThis,
    "fetch",
    async (path: string, init: RequestInit) => {
      if (network.down) throw new TypeError("Failed to fetch");
      const put = init.method === "PUT";
      if (put && network.refusesPuts) return new Response("", { status: 503 });
      let call = put ? request.PUT(path) : request.GET(path);
      for (const [name, value] of Object.entries(
        init.headers as Record<string, string>,
      )) {
        call = call.header(name, value);
      }
      const { status, body } = await (put
        ? call.send(init.body as string)
        : call.send());
      const text = await body.text();
      return new Response(status === 204 ? null : text, { status });
    },
  );
  t.after(() => fetching.mock.restore());
  return {
    network,
    person: async (email: string) => {
      const user = await findUser(email);
      return {
        id: user.toDetails().id,
        /** The session, and the page the server makes for it. */
        signIn: async () => {
          await request.become(user.id!);
          page.__PAGE_DATA__ = { user: user.toDetails() };
        },
        /** The verses the server holds for this account. */
        stored: async (): Promise<number[]> =>
          await Model.knex()("gutentype_read_progress")
            .where({ user_id: user.id })
            .orderBy("verse")
            .pluck("verse"),
      };
    },
    /** The session ends. What the browser holds stays. */
    sessionEnds: () => {
      request = startApp(context.get(Application, kMain));
      delete page.__PAGE_DATA__;
    },
  };
}

/** A page of the site as it opens for whoever is signed in, with every translation read. */
async function open() {
  const store = new read.ReadProgressStore();
  await store.load("bsb");
  await store.load("kjv");
  await store.settled();
  return store;
}

test("one account's verses are neither shown to the next account nor sent under it", async (t) => {
  const site = browser(t);
  const a = await site.person("user1@keybr.com");
  const b = await site.person("user2@keybr.com");

  await a.signIn();
  const first = await open();
  first.record(row(1, 1000));
  first.record(row(2, 2000));
  await first.settled();
  deepEqual(await a.stored(), [1, 2]);
  site.sessionEnds();

  await b.signIn();
  const second = await open();
  deepEqual(verses(second.rows("bsb")), []);
  deepEqual(await b.stored(), []);

  second.record(row(3, 3000));
  await second.settled();
  deepEqual(await b.stored(), [3]);
  site.sessionEnds();

  await a.signIn();
  deepEqual(verses((await open()).rows("bsb")), [1, 2]);
  deepEqual(await a.stored(), [1, 2]);
});

test("signed out, no verse of an account is shown", async (t) => {
  const site = browser(t);
  const a = await site.person("user1@keybr.com");
  await a.signIn();
  const mine = await open();
  mine.record(row(1, 1000));
  await mine.settled();
  site.sessionEnds();

  const guest = await open();
  deepEqual(verses(guest.rows("bsb")), []);
  guest.record(row(2, 2000));
  await guest.settled();
  deepEqual(verses((await open()).rows("bsb")), [2]);
  equal((await a.stored()).length, 1);
});

test("verses typed signed out go to the first account that signs in, of every translation at once", async (t) => {
  const site = browser(t);
  const a = await site.person("user1@keybr.com");
  const b = await site.person("user2@keybr.com");
  const guest = await open();
  guest.record(row(1, 1000));
  guest.record(row(2, 1000, { pack: "kjv" }));
  await guest.settled();
  deepEqual(await a.stored(), []);

  // The first page opened signed in reads one translation only.
  await a.signIn();
  const first = new read.ReadProgressStore();
  await first.load("bsb");
  await first.settled();
  deepEqual(await a.stored(), [1]);
  site.sessionEnds();
  deepEqual(verses((await open()).rows("kjv")), []);

  await b.signIn();
  const second = await open();
  deepEqual([...second.rows("bsb"), ...second.rows("kjv")], []);
  deepEqual(await b.stored(), []);
  site.sessionEnds();

  await a.signIn();
  await open();
  deepEqual(await a.stored(), [1, 2]);
});

test("signing out takes what the server has out of the browser", async (t) => {
  const site = browser(t);
  const a = await site.person("user1@keybr.com");
  await a.signIn();
  const store = await open();
  store.record(row(1, 1000));
  store.record(row(2, 1000, { pack: "kjv" }));
  await store.settled();
  // Another tab of theirs typed one that this page never saw, and it was not sent.
  await new read.IdbReadRows(a.id).put([row(3, 3000)]);
  equal(await read.holdsAccountRows(), true);

  await store.leave(a.id);
  equal(await read.holdsAccountRows(), false);
  deepEqual(await a.stored(), [1, 2, 3]);
});

test("a verse not sent at sign-out stays for its account, shown to nobody else, and goes up when it is back", async (t) => {
  const site = browser(t);
  const a = await site.person("user1@keybr.com");
  const b = await site.person("user2@keybr.com");
  await a.signIn();
  const store = await open();
  store.record(row(1, 1000));
  await store.settled();
  site.network.down = true;
  store.record(row(2, 2000));
  await store.leave(a.id);
  site.network.down = false;
  site.sessionEnds();

  deepEqual(verses((await open()).rows("bsb")), []);
  equal(await read.holdsAccountRows(), true);
  await b.signIn();
  const other = await open();
  deepEqual(verses(other.rows("bsb")), []);
  await other.leave(b.id);
  deepEqual(await b.stored(), []);
  site.sessionEnds();

  await a.signIn();
  deepEqual(verses((await open()).rows("bsb")), [1, 2]);
  deepEqual(await a.stored(), [1, 2]);
});

test("a sign-out that the server half answers takes out only what it has", async (t) => {
  const site = browser(t);
  const a = await site.person("user1@keybr.com");
  await a.signIn();
  const store = await open();
  store.record(row(1, 1000));
  await store.settled();
  site.network.refusesPuts = true;
  store.record(row(1, 5000)); // Typed again: the server has the older typing.
  store.record(row(2, 2000));
  await store.settled();
  await store.leave(a.id);
  const left = await new read.IdbReadRows(a.id).read("bsb");
  deepEqual(left.map(({ verse, ts }) => [verse, ts]).sort(), [
    [1, 5000],
    [2, 2000],
  ]);
});

test("a deleted account takes its verses out of this browser, and nobody else's", async (t) => {
  const site = browser(t);
  const a = await site.person("user1@keybr.com");
  const b = await site.person("user2@keybr.com");
  for (const { id } of [a, b]) {
    await new read.IdbReadRows(id).put([row(1, 1), row(1, 1, { pack: "kjv" })]);
  }
  await a.signIn();
  equal(await (await open()).erase(a.id), true);
  deepEqual(await new read.IdbReadRows(a.id).read("bsb"), []);
  deepEqual(await new read.IdbReadRows(a.id).read("kjv"), []);
  equal((await new read.IdbReadRows(b.id).read("bsb")).length, 1);
  equal((await new read.IdbReadRows(b.id).read("kjv")).length, 1);
});

test("a page left open sends nothing under the account that signed in since", async (t) => {
  const site = browser(t);
  const a = await site.person("user1@keybr.com");
  const b = await site.person("user2@keybr.com");
  await a.signIn();
  const stale = await open();
  const { __PAGE_DATA__: pageOfA } = page;
  await b.signIn(); // In another tab: the session is theirs, and the first tab is still the page of A.
  page.__PAGE_DATA__ = pageOfA;
  stale.record(row(1, 1000));
  await stale.settled();
  await stale.sync("bsb");
  deepEqual(await a.stored(), []);
  deepEqual(await b.stored(), []);

  await a.signIn();
  await open();
  deepEqual(await a.stored(), [1]);
});

test("the Read routes and the settings write refuse a request made for another account", async () => {
  const request = startApp(context.get(Application, kMain));
  const a = await findUser("user1@keybr.com");
  const b = await findUser("user2@keybr.com");
  await request.become(b.id!);
  const [mine, theirs] = [b, a].map((user) => user.toDetails().id);
  const path = "/_/gutentype/read";
  const body = { rows: [row(1, 1000)] };
  const settings = "/_/sync/settings";
  const as = (id: string) => ({
    get: async () =>
      (await request.GET(`${path}?pack=bsb`).header(accountHeader, id).send())
        .status,
    put: async () =>
      (await request.PUT(path).header(accountHeader, id).send(body)).status,
    set: async (pack: string) =>
      (
        await request
          .PUT(settings)
          .header(accountHeader, id)
          .send({ "gutentype.pack": pack })
      ).status,
    unset: async () =>
      (await request.DELETE(settings).header(accountHeader, id).send()).status,
  });
  const kept = async () =>
    await (await request.GET(settings).send()).body.json<object>();

  equal(await as(mine).put(), 204);
  equal(await as(mine).get(), 200);
  equal(await as(mine).set("kjv"), 204);
  const before = await kept();
  equal(Object.values(before).includes("kjv"), true);

  equal(await as(theirs).get(), 409);
  equal(await as(theirs).put(), 409);
  equal(await as(theirs).set("bsb"), 409);
  equal(await as(theirs).unset(), 409);
  deepEqual(await kept(), before);
});

test("a tab still running an earlier build, which names no account, goes on reading and saving for the one signed in", async () => {
  const path = "/_/gutentype/read";
  const request = startApp(context.get(Application, kMain));
  equal((await request.GET(`${path}?pack=bsb`).send()).status, 403);
  equal((await request.PUT(path).send({ rows: [row(1, 1000)] })).status, 403);

  const verses = async () => {
    const response = await request.GET(`${path}?pack=bsb`).send();
    equal(response.status, 200);
    const { rows } = await response.body.json<{ rows: VerseRow[] }>();
    return rows.map(({ verse }) => verse);
  };
  await request.become((await findUser("user1@keybr.com")).id!);
  equal((await request.PUT(path).send({ rows: [row(1, 1000)] })).status, 204);
  deepEqual(await verses(), [1]);
  await request.become((await findUser("user2@keybr.com")).id!);
  deepEqual(await verses(), []);
});

/** The database as the build before made it, opened the way that build opens it. */
function earlierBuild(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("gutentype-read", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("rows", {
        keyPath: ["pack", "book", "chapter", "verse"],
      });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function earlierRows(): Promise<unknown[]> {
  const db = await earlierBuild();
  const rows = await new Promise<unknown[]>((resolve) => {
    const request = db.transaction("rows").objectStore("rows").getAll();
    request.onsuccess = () => resolve(request.result);
  });
  db.close();
  return rows;
}

test("the verses of an earlier build count as typed signed out, once, and that build still reads its own", async (t) => {
  const site = browser(t);
  const a = await site.person("user1@keybr.com");
  const b = await site.person("user2@keybr.com");
  const old = [row(1, 1000), row(2, 2000)];
  const db = await earlierBuild();
  const tx = db.transaction("rows", "readwrite");
  for (const one of old) tx.objectStore("rows").put(one);
  await new Promise<void>((resolve) => (tx.oncomplete = () => resolve()));
  db.close();

  // Two tabs open at the same moment.
  const [guest] = await Promise.all([open(), open()]);
  deepEqual(verses(guest.rows("bsb")), [1, 2]);

  await a.signIn();
  const store = await open();
  deepEqual(await a.stored(), [1, 2]);
  store.record(row(3, 3000));
  await store.leave(a.id);
  site.sessionEnds();

  deepEqual(verses((await open()).rows("bsb")), []);
  await b.signIn();
  deepEqual(verses((await open()).rows("bsb")), []);
  deepEqual(await b.stored(), []);
  deepEqual(await earlierRows(), old);
});

test("/privacy says whose the verses in a browser are, what a sign-out takes and what stays", () => {
  const text = privacyCopy.sections.flatMap((s) => s.paragraphs).join(" ");
  for (const said of [
    "Verses typed here while someone is signed in are kept under that account's id and go to no other account.",
    "the ones their account has are deleted from this browser",
    "Any not sent yet stay, shown to nobody else, until that person signs in here again",
    "those count as typed without an account, and an older copy of them stays",
    "The copies of your day records, your verses and your Read keystrokes in the browser you do it in are deleted too",
  ]) {
    isTrue(text.includes(said), said);
  }
  isTrue(!text.includes("So do verses that someone typed here while signed"));
});

test("a browser that never had an earlier build gets no database of it", async () => {
  await open();
  deepEqual(
    (await indexedDB.databases()).map(({ name }) => name),
    [read.readDbName],
  );
});

test("typing a verse again as somebody else does not replace the unsent one", async (t) => {
  const site = browser(t);
  const a = await site.person("user1@keybr.com");
  const b = await site.person("user2@keybr.com");
  await a.signIn();
  const first = await open();
  site.network.down = true;
  first.record(row(1, 1000, { speed: 111 }));
  await first.settled();
  site.sessionEnds();
  site.network.down = false;

  await b.signIn();
  const second = await open();
  second.record(row(1, 2000, { speed: 222 }));
  await second.settled();
  deepEqual(await a.stored(), []);
  site.sessionEnds();

  await a.signIn();
  equal((await open()).rows("bsb")[0].speed, 111);
  deepEqual(await a.stored(), [1]);
  const [{ speed }] = await Model.knex()("gutentype_read_progress")
    .where({ ts: 1000 })
    .select("speed");
  equal(speed, 111);
});
