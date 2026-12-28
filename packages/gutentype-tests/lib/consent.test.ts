/*
 * ISC-131 and ISC-112 against the real server: the sentence names days and minutes, an account that agreed to the
 * older one sends no day record until it agrees to this one, and then two browsers read the same days.
 */
import { deepEqual, equal, match } from "node:assert/strict";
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
import { accountHeader } from "@gutentype/content";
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
