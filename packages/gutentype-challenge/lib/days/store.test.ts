/*
 * ISC-112, browser side: the goal, the day records and the streak read the same in a second browser, by way of a
 * stand-in for the account that merges as the server does. ISC-131: nothing is sent before the sentence is agreed to.
 */
import { afterEach, mock, test } from "node:test";
import { deepEqual, equal, isFalse, isTrue } from "rich-assert";
import { type DayRecord } from "../daily/contract.ts";
import { localDate } from "../daily/dates.ts";
import { mergeDayRecords } from "../daily/day-records.ts";
import { IdbDays } from "../daily/local.ts";
import { streak } from "../daily/streak.ts";
import { type Agreement, browserAgreement } from "./agreement.ts";
import { HttpDays, type RemoteDays } from "./remote.ts";
import { type DaysAccount, DaysStore } from "./store.ts";

// No day before the launch is ever sent, so the days before today need a today well after it.
mock.timers.enable({ apis: ["Date"], now: Date.parse("2027-03-01T12:00:00Z") });

const ago = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return localDate(date);
};
const day = (daysAgo: number, minutes: number, met = minutes >= 30) => ({
  date: ago(daysAgo),
  minutes,
  goal: 30,
  met,
});

class Account implements RemoteDays {
  days: DayRecord[] = [];
  readonly puts: DayRecord[][] = [];
  down = false;
  async get() {
    return this.down ? null : structuredClone(this.days);
  }
  async put(days: readonly DayRecord[]) {
    if (this.down) return false;
    this.puts.push([...days]);
    this.days = mergeDayRecords(this.days, days);
    return true;
  }
}

function fakeStorage(): Storage {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  } as Storage;
}

const open: DaysStore[] = [];
afterEach(() => {
  for (const store of open.splice(0)) store.close();
});

async function browser(
  remote: Account,
  {
    days = [],
    agreement = agreed(),
    account = { id: "u1", goal: 30 },
    storage = new IDBFactory(),
    sendEveryMs = 5,
  }: {
    sendEveryMs?: number;
    days?: DayRecord[];
    storage?: IDBFactory;
    agreement?: Agreement;
    account?: DaysAccount | null;
  } = {},
) {
  if (days.length > 0) await new IdbDays(storage).put(days); // Typed signed out.
  const store = new DaysStore({
    local: new IdbDays(storage),
    remote,
    agreement,
    account: () => account,
    sendEveryMs,
  });
  open.push(store);
  return store;
}

function agreed(): Agreement {
  const agreement = newAgreement();
  agreement.give("u1");
  return agreement;
}
function newAgreement(storage = fakeStorage()): Agreement {
  return browserAgreement(() => storage);
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 40));

test("signed out, everything works and nothing is asked of the server", async () => {
  const remote = new Account();
  const store = await browser(remote, { account: null });
  await store.load();
  await store.add(60_000);
  await settle();
  equal(store.view().days[0].minutes, 1);
  isFalse(store.view().unasked);
  deepEqual(remote.puts, []);
});

test("a second browser shows the same days, goal and streak; overlapping days keep the larger minutes", async () => {
  const remote = new Account();
  const account = { id: "u1", goal: 20 };
  const a = await browser(remote, {
    account,
    days: [day(3, 31), day(2, 12), day(1, 40)],
  });
  await a.load();
  const b = await browser(remote, {
    account,
    days: [day(2, 35), day(1, 5), day(9, 8)],
  });
  await b.load();
  await a.sync();
  const sorted = (store: DaysStore) => mergeDayRecords(store.view().days, []);
  deepEqual(sorted(a), sorted(b));
  deepEqual(
    sorted(b).map(({ minutes, met }) => [minutes, met]),
    [
      [8, false],
      [31, true],
      [35, true],
      [40, true],
    ],
  );
  equal(a.view().goal, 20);
  equal(b.view().goal, 20);
  deepEqual(streak(b.view().days, 20), { current: 3, longest: 3, total: 3 });
  // A sync with nothing new sends nothing.
  const puts = remote.puts.length;
  await b.sync();
  equal(remote.puts.length, puts);
});

test("minutes typed while signed in reach the account together, not one by one", async () => {
  const remote = new Account();
  const store = await browser(remote, { sendEveryMs: 200 });
  await store.load();
  for (let i = 0; i < 20; i++) await store.add(6000);
  await new Promise((resolve) => setTimeout(resolve, 600));
  equal(remote.days[0].minutes, 2);
  isTrue(remote.puts.length < 20);
});

test("minutes typed while the server is away are sent by the next sync", async () => {
  const remote = new Account();
  const store = await browser(remote);
  await store.load();
  remote.down = true;
  await store.add(60_000);
  await settle();
  deepEqual(remote.days, []);
  remote.down = false;
  await store.sync();
  deepEqual(
    remote.puts.flat().map(({ minutes }) => minutes),
    [1],
  );
});

test("one record the server would refuse does not hold back the rest", async () => {
  const remote = new Account();
  const store = await browser(remote, {
    days: [
      day(1, 40),
      day(-1, 5), // Before a flight west: it waits for its date.
      day(-9, 5), // Under a clock that was wrong.
      { ...day(2, 5), goal: 0, met: false }, // With the goal switched off.
    ],
  });
  await store.load();
  deepEqual(
    remote.puts.map((days) => days.map(({ date }) => date)),
    [[ago(1)]],
  );
  equal(store.view().days.length, 4);
});

test("malformed rows in this browser are neither shown nor sent at the first sign-in", async () => {
  const storage = new IDBFactory();
  const remote = new Account();
  const store = await browser(remote, { storage, days: [day(1, 40)] });
  await new Promise<void>((resolve, reject) => {
    const request = storage.open("gutentype-daily");
    request.onerror = () => {
      reject(request.error);
    };
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("days", "readwrite");
      const rows = tx.objectStore("days");
      rows.put({ ...day(2, 5), minutes: NaN });
      rows.put({ ...day(3, 5), minutes: "12" });
      rows.put({ ...day(4, 5), minutes: 99999 });
      rows.put({ date: ago(5) });
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
    };
  });
  await store.load();
  deepEqual(remote.days, [day(1, 40)]);
  deepEqual(store.view().days, [day(1, 40)]);
});

test("malformed rows from the network are dropped, and a body that is no list is no answer", async () => {
  const { fetch } = globalThis;
  const answer = (body: unknown) => {
    globalThis.fetch = async () => new Response(JSON.stringify(body));
  };
  try {
    answer({ days: [null, { ...day(2, 5), minutes: "5" }, day(1, 40)] });
    deepEqual(await new HttpDays().get(), [day(1, 40)]);
    for (const body of [null, [], {}, { days: {} }]) {
      answer(body);
      equal(await new HttpDays().get(), null);
    }
  } finally {
    globalThis.fetch = fetch;
  }
});

test("a goal set on this page is not undone by the older one the page came with", async () => {
  const remote = new Account();
  const store = await browser(remote, { account: { id: "u1", goal: 45 } });
  await store.setGoal(10);
  await store.load();
  equal(store.view().goal, 10);
});

test("before the sentence is agreed to, days come in but none go out", async () => {
  const remote = new Account();
  const storage = fakeStorage();
  const store = await browser(remote, {
    agreement: newAgreement(storage),
    days: [day(1, 40)],
  });
  await store.load();
  isTrue(store.view().unasked);
  await store.add(60_000);
  await settle();
  await store.flush();
  await store.sync();
  deepEqual(remote.puts, []);
  equal(store.view().days.length, 2, "the browser's own records keep working");

  await store.agree();
  isFalse(store.view().unasked);
  equal(remote.days.length, 2);

  // The same browser remembers, and a second one learns it from the account's own records.
  const again = await browser(remote, { agreement: newAgreement(storage) });
  await again.load();
  isFalse(again.view().unasked);
  const second = await browser(remote, { agreement: newAgreement() });
  await second.load();
  isFalse(second.view().unasked);
});

test("signing out sends the last minutes and leaves nothing behind for the next person", async () => {
  const storage = new IDBFactory();
  const remote = new Account();
  const store = await browser(remote, { storage });
  await store.load();
  await store.add(60_000);
  await store.leave({ send: true });
  equal(remote.days[0].minutes, 1);
  deepEqual(store.view().days, []);
  await store.add(60_000); // The page may still be there for a moment.
  await settle();
  equal(remote.puts.length, 1);

  const other = new Account();
  const agreement = newAgreement();
  agreement.give("u2");
  const next = await browser(other, {
    storage,
    agreement,
    account: { id: "u2", goal: 30 },
  });
  await next.load();
  deepEqual(
    other.puts.flat().filter(({ minutes }) => minutes > 1),
    [],
  );
});

test("signing out or deleting the account erases the days, even for the same person coming back", async () => {
  for (const send of [true, false]) {
    const storage = new IDBFactory();
    const store = await browser(new Account(), { storage, days: [day(1, 40)] });
    await store.load();
    await store.leave({ send });
    const back = await browser(new Account(), { storage });
    await back.load();
    deepEqual(back.view().days, []);
  }
});

test("a session that ran out keeps the unsent days for its own person, unseen by a guest", async () => {
  const storage = new IDBFactory();
  const remote = new Account();
  remote.down = true;
  const store = await browser(remote, { storage, days: [day(1, 40)] });
  await store.load();
  store.close();

  const guest = await browser(remote, { storage, account: null });
  await guest.load();
  deepEqual(guest.view().days, []);

  remote.down = false;
  const back = await browser(remote, { storage });
  await back.load();
  deepEqual(back.view().days, [day(1, 40)]);
  deepEqual(remote.days, [day(1, 40)]);
});

test("the days of one account never reach another that signs in without a sign-out between", async () => {
  const storage = new IDBFactory();
  const first = new Account();
  const a = await browser(first, { storage, days: [day(1, 40)] });
  await a.load();
  equal(first.days.length, 1);
  const second = new Account();
  const agreement = newAgreement();
  agreement.give("u2");
  const b = await browser(second, {
    storage,
    agreement,
    account: { id: "u2", goal: 30 },
  });
  await b.load();
  deepEqual(b.view().days, []);
  await a.add(60_000); // The tab the first person left open.
  await settle();
  equal(first.puts.length, 1);
  deepEqual(second.puts, []);
});

test("a lesson typed across midnight shows and sends both days, and another view of this browser hears of it", async () => {
  const storage = new IDBFactory();
  const remote = new Account();
  const store = await browser(remote, { storage });
  const other = await browser(new Account(), { storage });
  await store.load();
  await other.load();
  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  await store.add(5 * 60_000, midnight.getTime() + 2 * 60_000);
  await settle();
  const both = [
    { date: ago(1), minutes: 3, goal: 30, met: false },
    { date: ago(0), minutes: 2, goal: 30, met: false },
  ];
  deepEqual(mergeDayRecords(store.view().days, []), both);
  deepEqual(mergeDayRecords(other.view().days, []), both);
  deepEqual(remote.days, both);
});

test("after the account is deleted its last minutes are not sent", async () => {
  const remote = new Account();
  const store = await browser(remote);
  await store.load();
  await store.add(60_000);
  await store.leave({ send: false });
  await settle();
  deepEqual(remote.puts, []);
  deepEqual(store.view().days, []);
});

test("minutes typed before the goal is known are sent only once it is", async () => {
  const remote = new Account();
  const store = await browser(remote, { account: { id: "u1", goal: null } });
  await store.load();
  equal(store.view().goal, null);
  await store.add(12 * 60_000);
  await settle();
  deepEqual(remote.puts, []);
  await store.setGoal(10);
  await settle();
  deepEqual(remote.days, [{ date: ago(0), minutes: 12, goal: 10, met: true }]);
});

test("agreeing on the sign-in form counts for the account that signs in next, and for no other", () => {
  const storage = fakeStorage();
  const agreement = newAgreement(storage);
  isFalse(agreement.has("u1"));
  agreement.onForm();
  isTrue(agreement.has("u1"));
  isTrue(agreement.has("u1"));
  isFalse(agreement.has("u2"));
  agreement.forget("u1");
  isFalse(newAgreement(storage).has("u1"));
});

test("with storage blocked the answer lasts for the page", () => {
  const agreement = browserAgreement(() => {
    throw new Error("blocked");
  });
  isFalse(agreement.has("u1"));
  agreement.give("u1");
  isTrue(agreement.has("u1"));
});
