/*
 * One browser with more than one tab, more than one person, or a server or a disk that does not answer: whose days are
 * sent and shown, and what is erased.
 */
import { afterEach, mock, test } from "node:test";
import { deepEqual, equal, isFalse, isNull, isTrue } from "rich-assert";
import { type DayRecord } from "../daily/contract.ts";
import { localDate } from "../daily/dates.ts";
import { mergeDayRecords } from "../daily/day-records.ts";
import { dailyDbName, IdbDays } from "../daily/local.ts";
import { browserAgreement } from "./agreement.ts";
import { browserErasures } from "./erasures.ts";
import { HttpDays, type RemoteDays } from "./remote.ts";
import { DaysStore, type DaysStoreOptions } from "./store.ts";

mock.timers.enable({ apis: ["Date"], now: Date.parse("2027-03-01T12:00:00Z") });

const minute = 60_000;
const today = localDate();
const yesterday = localDate(new Date(Date.now() - 86_400_000));
const day = (minutes: number, goal = 30, met = minutes >= goal, date = today) =>
  ({ date, minutes, goal, met }) satisfies DayRecord;

/** The server: every account's days, and the one session this browser's cookie holds. */
class Server implements RemoteDays {
  session: string | null = null;
  down = false;
  gets = 0;
  readonly asked: string[] = [];
  readonly days = new Map<string, DayRecord[]>();
  of = (id: string) => this.days.get(id) ?? [];
  #refusal(id: string) {
    this.asked.push(id);
    if (this.down || this.session == null) return null;
    return id === this.session ? undefined : ("refused" as const);
  }
  async get(id: string) {
    this.gets++;
    const refusal = this.#refusal(id);
    return refusal === undefined ? structuredClone(this.of(id)) : refusal;
  }
  async put(id: string, days: readonly DayRecord[]) {
    const refusal = this.#refusal(id);
    if (refusal !== undefined) return refusal;
    this.days.set(id, mergeDayRecords(this.of(id), days));
    return this.of(id).filter(({ date }) => days.some((d) => d.date === date));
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
  mock.restoreAll();
  for (const store of open.splice(0)) store.close();
});

function browser(server: Server, goal = 30) {
  const storage = new IDBFactory();
  const marks = fakeStorage();
  for (const id of ["a", "b"]) browserAgreement(() => marks).give(id);
  return {
    storage,
    marks,
    /** A page loaded now, signed in as `id` or, with null, signed out. */
    page: (id: string | null, options: DaysStoreOptions = {}) => {
      const store = new DaysStore({
        local: new IdbDays(storage),
        remote: server,
        agreement: browserAgreement(() => marks, fakeStorage),
        erasures: browserErasures(() => marks),
        account: () => (id == null ? null : { id, goal }),
        sendEveryMs: 5,
        ...options,
      });
      open.push(store);
      return store;
    },
  };
}

const settle = (ms = 60) => new Promise((resolve) => setTimeout(resolve, ms));

/** What is on disk, read past the store. */
async function onDisk(storage: IDBFactory) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = storage.open(dailyDbName);
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(request.error);
    };
  });
  const tx = db.transaction(["days", "settings"]);
  const days = tx.objectStore("days").getAll();
  const saved = tx.objectStore("settings").get("savedAccount");
  await new Promise((resolve) => (tx.oncomplete = resolve));
  db.close();
  return [...days.result, ...(saved.result?.days ?? [])];
}

test("a page whose session has become someone else's sends them nothing, stops, and says so", async () => {
  const server = new Server();
  server.session = "a";
  const { page } = browser(server);
  const a = page("a", { sendEveryMs: 60_000 });
  await a.load();
  await a.add(11 * minute);
  server.session = "b"; // Signed in by another tab, no page of theirs loaded yet.

  await a.flush();
  deepEqual([server.of("a"), server.of("b")], [[], []]);
  isTrue(a.view().moved);
  deepEqual(a.view().days, [], "shown under someone else's session");

  const { length } = server.asked;
  await a.add(2 * minute);
  await a.flush();
  await a.sync();
  equal(server.asked.length, length, "it still asks as someone it is not");
  deepEqual(a.view().days, [day(2)], "typing goes on, with the same goal");
  equal(await a.leave({ send: true }), "moved");
});

test("the last minutes of a page are read again before they are sent", async () => {
  const server = new Server();
  server.session = "a";
  const { page } = browser(server);
  const slow = { sendEveryMs: 60_000 };
  const a = page("a", slow);
  await a.load();
  await a.add(25 * minute);
  server.session = "b";
  const b = page("b", slow);
  await b.load();
  await b.add(3 * minute);
  await a.flush(); // Its own refresh has not run yet.
  isFalse(server.asked.slice(server.asked.indexOf("b")).includes("a"));
  deepEqual(server.of("b"), [day(3)]);
});

test("a tab left open from before a sign-in counts for the account and shows its days", async () => {
  const server = new Server();
  server.days.set("a", [day(1, 30, false, yesterday)]);
  const { page } = browser(server);
  const old = page(null);
  await old.load();
  await old.setGoal(30);
  await old.add(5 * minute);
  server.session = "a";
  const link = page("a");
  await link.load();

  await Promise.all([old.add(4 * minute), old.add(6 * minute)]);
  await settle();
  const both = [day(1, 30, false, yesterday), day(15)];
  for (const store of [old, link]) {
    deepEqual(mergeDayRecords(store.view().days, []), both);
    equal(store.view().goal, 30);
  }
  deepEqual(server.of("a"), both);
  isTrue(old.view().moved);
  isFalse(link.view().moved);

  // Signing out in one tab: the other goes on as a guest, and nothing is sent.
  equal(await link.leave({ send: true }), "left");
  server.session = null;
  await old.setGoal(30);
  await old.add(2 * minute);
  await settle();
  deepEqual(old.view().days, [day(2)]);
  deepEqual(server.of("a"), both);
});

for (const [what, days, answered, expected] of [
  ["today's minutes", 25, true, "unsent today"],
  ["minutes, and it never answered", 25, false, "unsure"],
] as const) {
  test(`signing out with the server away and ${what} here erases nothing until the person says so`, async () => {
    const server = new Server();
    server.session = "a";
    const { page, storage } = browser(server);
    const a = page("a", { leaveWithinMs: 50 });
    server.down = !answered;
    await a.load();
    server.down = true;
    await a.add(days * minute);

    equal(await a.leave({ send: true }), expected);
    deepEqual(a.view().days, [day(25)]);
    deepEqual(await onDisk(storage), [day(25)]);

    // Staying: the next minutes add up, and all of it arrives when the server is back.
    server.down = false;
    await a.add(minute);
    await settle();
    deepEqual(server.of("a"), [day(26)]);

    server.down = true;
    await a.add(minute);
    equal(await a.leave({ send: true, anyway: true }), "left");
    deepEqual(await onDisk(storage), []);
  });
}

test("a server that never answers does not keep the person waiting, and nothing is erased", async () => {
  const server = new Server();
  server.session = "a";
  const { page } = browser(server);
  const a = page("a", { leaveWithinMs: 50, sendEveryMs: 60_000 });
  await a.load();
  await a.add(5 * minute);
  server.get = () => new Promise(() => {});
  equal(await a.leave({ send: true }), "unsent today");
  deepEqual(a.view().days, [day(5)]);
});

test("a person who has not agreed is told before a sign-out that their days are not in the account", async () => {
  const server = new Server();
  server.session = "c";
  const { page } = browser(server);
  const c = page("c");
  await c.load();
  await c.add(5 * minute);
  equal(await c.leave({ send: true }), "unsent today");
  await c.agree();
  equal(await c.leave({ send: true }), "left");
  deepEqual(server.of("c"), [day(5)]);
});

test("whether the person agreed is not known until the server answers, and is found out later", async () => {
  const server = new Server();
  server.session = "c";
  server.down = true;
  const { page } = browser(server);
  const c = page("c");
  isNull(c.view().unasked);
  isTrue(c.view().pending);
  await c.load();
  isNull(c.view().unasked);
  server.down = false;
  window.dispatchEvent(new window.Event("focus"));
  await settle();
  isTrue(c.view().unasked);
  await c.agree();
  isFalse(c.view().unasked);
});

test("minutes typed while a session had run out are added to the account's when it returns, once", async () => {
  const server = new Server();
  server.session = "a";
  const { page } = browser(server);
  const first = page("a");
  await first.load();
  await first.add(15 * minute);
  await settle();
  deepEqual(server.of("a"), [day(15)]);
  first.close();
  for (const [typed, total] of [
    [20, 35],
    [0, 35],
    [5, 40],
  ]) {
    server.session = null;
    const guest = page(null);
    await guest.load();
    await guest.setGoal(30);
    if (typed > 0) await guest.add(typed * minute);
    deepEqual(guest.view().days, typed > 0 ? [day(typed)] : []);
    guest.close();
    server.session = "a";
    const back = page("a");
    await back.load();
    deepEqual(back.view().days, [day(total)]);
    deepEqual(server.of("a"), [day(total)]);
    back.close();
  }
});

test("the goal of a merged day is the same whichever side held which row", async () => {
  const rows = [
    day(40, 60),
    day(30, 30),
    day(10, 60),
    day(5, 20),
    day(25, 25),
    day(19, 19),
    day(40, 20),
  ];
  for (const x of rows) {
    for (const y of rows) {
      const goals = [];
      const kept = [];
      for (const [here, there] of [
        [x, y],
        [y, x],
      ]) {
        const server = new Server();
        server.session = "a";
        server.days.set("a", [there]);
        const { page, storage } = browser(server, 20);
        await new IdbDays(storage).put([here]);
        const store = page("a");
        await store.load();
        goals.push(store.view().days);
        kept.push(server.of("a"));
      }
      const which = JSON.stringify([x, y]);
      deepEqual(goals[0], goals[1], which);
      if (goals[0][0].met) deepEqual(kept, [goals[0], goals[0]], which);
    }
  }
});

test("two open browsers of one account show the same without a reload, and stop sending", async () => {
  const server = new Server();
  server.session = "a";
  server.days.set("a", [day(10)]);
  const [one, two] = [browser(server).page("a"), browser(server).page("a")];
  await one.load();
  await two.load();
  await two.add(14 * minute);
  await settle();
  deepEqual(server.of("a"), [day(24)]);
  deepEqual(one.view().days, [day(10)]);
  window.dispatchEvent(new window.Event("focus")); // Looked at again.
  await settle();
  deepEqual(one.view().days, [day(24)]);

  // What a send is answered with is shown too.
  server.days.set("a", [day(50, 45)]);
  await one.add(minute);
  await settle();
  deepEqual(one.view().days, [day(50, 45)]);

  const { length } = server.asked;
  await one.flush();
  await two.flush();
  equal(server.asked.length, length);
});

test("an open page asks again on a slow timer", async () => {
  const server = new Server();
  server.session = "a";
  const store = browser(server).page("a", { syncEveryMs: 30 });
  await store.load();
  server.days.set("a", [day(7)]);
  await settle(100);
  deepEqual(store.view().days, [day(7)]);
  store.close();
  const { gets } = server;
  await settle(100);
  equal(server.gets, gets);
});

test("a day whose goal the account keeps otherwise is not sent over and over", async () => {
  const server = new Server();
  server.session = "a";
  server.days.set("a", [day(5, 60)]);
  const store = browser(server, 20).page("a");
  await store.load();
  await store.sync();
  await store.flush();
  equal(server.asked.length, server.gets);
});

test("days this browser would not erase are not called erased, and go before anything is shown at the next load", async () => {
  const server = new Server();
  server.session = "a";
  const { page, storage } = browser(server);
  const a = page("a");
  await a.load();
  await a.add(25 * minute);
  a.close();
  const stuck = mock.method(IDBDatabase.prototype, "transaction", () => {
    throw new DOMException("no", "InvalidStateError");
  });
  equal(await a.leave({ send: false }), "erase again");
  deepEqual(a.view().days, []);
  // Another tab: the first one keeps its own copy of the days, and tries once more a moment later.
  const reopened = () =>
    new IdbDays({ open: storage.open.bind(storage) } as IDBFactory);
  const next = page("a", { local: reopened() });
  const shown: DayRecord[][] = [];
  next.subscribe(() => shown.push([...next.view().days]));
  stuck.mock.restore();
  equal((await onDisk(storage)).length, 1);
  server.days.clear(); // The account was deleted, or is empty.
  await next.load();
  deepEqual(shown.flat(), []);
  deepEqual(await onDisk(storage), []);
  deepEqual(server.of("a"), []);

  // Once erased it is over: what is typed after it stays.
  await next.add(2 * minute);
  await settle(400);
  const later = page("a", { local: reopened() });
  await later.load();
  deepEqual(later.view().days, [day(2)]);
});

test("storage that works again does not sign a page back in", async () => {
  const server = new Server();
  server.session = "a";
  const { page, storage } = browser(server);
  const full = mock.method(IDBObjectStore.prototype, "put", () => {
    throw new DOMException("full", "QuotaExceededError");
  });
  const a = page("a");
  await a.load();
  isTrue(a.view().temporary);
  await a.add(5 * minute);
  await a.leave({ send: true });
  full.mock.restore();
  for (let i = 0; i < 30 && a.view().temporary; i++) await settle(100);
  isFalse(a.view().temporary);
  await a.add(2 * minute); // The page is still there for a moment.
  await settle(20);
  deepEqual(a.view().days, [{ ...day(2), goal: 0 }]);
  deepEqual(await onDisk(storage), [{ ...day(2), goal: 0 }]);
  deepEqual(server.of("a"), [day(5)]);
});

test("deleting an account takes its hidden days too, and leaves those of whoever is signed in now", async () => {
  const server = new Server();
  server.session = "a";
  const { page, storage } = browser(server);
  const a = page("a");
  await a.load();
  await a.add(25 * minute);
  server.session = null;
  const guest = page(null);
  await guest.load(); // The session ran out: the account's days are hidden.
  await guest.setGoal(30);
  await guest.add(3 * minute);
  equal((await onDisk(storage)).length, 2);
  equal(await a.leave({ send: false }), "left");
  deepEqual(await onDisk(storage), [day(3)]);
});

test("a browser without AbortSignal.timeout still sends and receives, and every request names the account", async () => {
  const { fetch } = globalThis;
  const { timeout } = AbortSignal;
  const named: unknown[] = [];
  delete (AbortSignal as any).timeout;
  globalThis.fetch = async (_url, init) => {
    named.push(new Headers(init?.headers).get("X-Gutentype-Account"));
    return new Response(JSON.stringify({ days: [day(12)] }));
  };
  try {
    deepEqual(await new HttpDays().get("a"), [day(12)]);
    deepEqual(await new HttpDays().put("a", [day(5)]), [day(12)]);
    globalThis.fetch = async () => new Response("{}", { status: 409 });
    equal(await new HttpDays().get("a"), "refused");
    equal(await new HttpDays().put("a", [day(5)]), "refused");
    globalThis.fetch = async () => new Response("{}", { status: 403 });
    equal(await new HttpDays().get("a"), "signed out");
    equal(await new HttpDays().put("a", [day(5)]), "signed out");
  } finally {
    globalThis.fetch = fetch;
    AbortSignal.timeout = timeout;
  }
  deepEqual(named, ["a", "a"]);
});
