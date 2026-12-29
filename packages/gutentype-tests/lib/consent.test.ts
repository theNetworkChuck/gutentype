/*
 * ISC-131 and ISC-112 against the real server: the sentence names days and minutes, an account that agreed to the
 * older one sends no day record until it agrees to this one, and then two browsers read the same days. ISC-167, the
 * same for the keystrokes in Read.
 */
import { deepEqual, equal, match, ok } from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { Application } from "@fastr/core";
import {
  browserAgreement,
  type DayRecord,
  type DaysAccount,
  daysPath,
  DaysStore,
  IdbDays,
  localDate,
  streak,
} from "@gutentype/challenge";
import { accountHeader, loadBook, Pack } from "@gutentype/content";
import {
  agreeToKeys,
  keysAgreement,
  keysPacks,
  makeTypist,
  openKeys,
  syncKeys,
} from "@gutentype/engine";
import { MemoryKeysStore } from "@gutentype/engine/lib/sync/memory-store.test-helper.ts";
import { consentSentence } from "@gutentype/pages";
import { IDBFactory } from "fake-indexeddb";
import { Model } from "objection";
import { findUser, kMain, startApp, TestContext } from "./server-harness.ts";

// No day before the launch is ever sent, so the days before today need a today well after it.
mock.timers.enable({ apis: ["Date"], now: Date.parse("2027-03-01T12:00:00Z") });

const context = new TestContext();

const ago = (days: number) =>
  localDate(new Date(Date.now() - days * 86_400_000), "UTC");
const day = (daysAgo: number, minutes: number): DayRecord => ({
  date: ago(daysAgo),
  minutes,
  goal: 30,
  met: minutes >= 30,
});

const open: DaysStore[] = [];
afterEach(() => {
  for (const store of open.splice(0)) store.close();
});

/** A browser signed in to the account, which has agreed only if it says so. Counts what it sends. */
async function browser(days: readonly DayRecord[]) {
  const user = await findUser("user1@keybr.com");
  const request = startApp(context.get(Application, kMain));
  await request.become(user.id!);
  const account: DaysAccount = { id: user.toDetails().id, goal: 30 };
  const storage = new IDBFactory();
  await new IdbDays(storage).put(days); // Typed signed out.
  const local = new IdbDays(storage);
  const sent: DayRecord[] = [];
  const store = new DaysStore({
    local,
    remote: {
      get: async (id) => {
        const response = await request
          .GET(daysPath)
          .header(accountHeader, id)
          .send();
        equal(response.status, 200);
        return (await response.body.json<{ days: DayRecord[] }>()).days;
      },
      put: async (id, rows) => {
        sent.push(...rows);
        const response = await request
          .PUT(daysPath)
          .header(accountHeader, id)
          .send({ days: rows });
        equal(response.status, 200);
        return (await response.body.json<{ days: DayRecord[] }>()).days;
      },
    },
    agreement: browserAgreement(
      () => null,
      () => null,
    ),
    account: () => account,
    sendEveryMs: 1,
  });
  open.push(store);
  await store.load();
  return { store, sent };
}

const rows = () => Model.knex()("gutentype_day").select();
const byDate = ({ store }: { store: DaysStore }) =>
  [...store.view().days].sort((a, b) => a.date.localeCompare(b.date));

test("the sentence a person agrees to names the books, the chapters, the days and the minutes", () => {
  match(consentSentence, /which books and chapters you typed/);
  match(consentSentence, /on which days and for how many minutes/);
});

test("an account that agreed to the older sentence sends no day record until it agrees to this one", async () => {
  const a = await browser([day(2, 31), day(1, 12)]);
  equal(a.store.view().unasked, true);
  await a.store.add(60_000);
  await a.store.flush();
  await a.store.sync();
  deepEqual(a.sent, []);
  deepEqual(await rows(), []);

  await a.store.agree();
  equal(a.store.view().unasked, false);
  equal((await rows()).length, 3);
});

test("ISC-167: the sentence names every key, its timing and that timing can identify a person", () => {
  match(consentSentence, /every key you press in Read, with its timing/);
  match(consentSentence, /Key timing like this can identify a person\.$/);
});

test("ISC-167: the sync asks for every translation there is", () => {
  deepEqual(
    [...keysPacks],
    [...Pack.ALL].map(({ id }) => id),
  );
});

/** The engine's own requests, made of the real server as this person, and what they sent. */
async function keysAccount(t: { after: (fn: () => void) => void }) {
  const user = await findUser("user1@keybr.com");
  const request = startApp(context.get(Application, kMain));
  await request.become(user.id!);
  const { id } = user.toDetails();
  const sent: string[] = [];
  const fetching = mock.method(
    globalThis,
    "fetch",
    async (path: string, init: RequestInit) => {
      const headers = Object.entries(init.headers as Record<string, string>);
      let call = init.method === "PUT" ? request.PUT(path) : request.GET(path);
      for (const [name, value] of headers) call = call.header(name, value);
      const { status, body } = await (init.method === "PUT"
        ? call.send(init.body as string)
        : call.send());
      if (init.method === "PUT") sent.push(`${status} ${init.body}`);
      const text = await body.text();
      return new Response(status === 204 ? null : text, { status });
    },
  );
  keysAgreement.forget(id);
  t.after(() => {
    fetching.mock.restore();
    keysAgreement.forget(id);
  });
  return { account: { id, email: user.email! }, sent };
}

/** The first verses of John, typed a minute apart by a made-up person. */
async function typedJohn(...verses: readonly number[]) {
  const typist = makeTypist({ seed: 167 });
  const { chapters } = await loadBook(Pack.BSB, "john");
  return verses.map((verse) =>
    typist.verse(
      { pack: "bsb", book: "john", chapter: 1, verse },
      chapters[0][verse - 1],
      Date.now() - 3_600_000 + verse * 60_000,
    ),
  );
}

test("ISC-167: an account that agreed to the older sentence sends no keystroke until it agrees to this one", async (t) => {
  const { account, sent } = await keysAccount(t);
  const a = await browser([day(1, 12)]);
  await a.store.agree(); // To days: what an account from before this sentence holds.
  const store = new MemoryKeysStore();
  for (const verse of await typedJohn(1, 2)) store.record(verse);
  equal(await openKeys(account, store), "consent-required");
  equal(await syncKeys(account.id, store), "consent-required");
  equal(sent.length, 0);
  deepEqual(await Model.knex()("gutentype_keystrokes").select(), []);

  equal(await agreeToKeys(account.id, store), "synced");
  equal(sent.length, 1);
  ok(sent[0].startsWith('204 {"pack":"bsb","rows":[{'));
  equal((JSON.parse(sent[0].slice(4)) as { rows: [] }).rows.length, 2);
  deepEqual(await store.unsent(account.id), []);
});

test(
  "ISC-167: a second browser holds the same keystrokes and is not asked",
  { todo: "the server's handlers for the stored record are still stubs" },
  async (t) => {
    const { account } = await keysAccount(t);
    const first = new MemoryKeysStore();
    for (const verse of await typedJohn(1, 2, 3)) first.record(verse);
    await openKeys(account, first);
    equal(await agreeToKeys(account.id, first), "synced");

    keysAgreement.forget(account.id); // Another browser has no mark.
    const second = new MemoryKeysStore();
    equal(await openKeys(account, second), "synced");
    deepEqual(second.getSnapshot().records, first.getSnapshot().records);
  },
);

test("a second browser reads the same days and streak, and is not asked again", async () => {
  const a = await browser([day(2, 31), day(1, 12)]);
  await a.store.agree();
  const b = await browser([day(1, 33), day(0, 30)]);
  equal(b.store.view().unasked, false);
  await a.store.sync();
  deepEqual(byDate(a), byDate(b));
  deepEqual(
    byDate(b).map(({ minutes }) => minutes),
    [31, 33, 30],
  );
  deepEqual(streak(b.store.view().days, 30, ago(0)), {
    current: 3,
    longest: 3,
    total: 3,
  });
});
