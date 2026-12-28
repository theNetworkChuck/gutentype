/*
 * A page that the browser kept from an earlier account takes nobody's days as it loads; an open page lets go of its
 * account when the server says that nobody is signed in; and Sign out asks about every minute that the account
 * does not have.
 */
import { afterEach, mock, test } from "node:test";
import { deepEqual, equal, isFalse, isTrue } from "rich-assert";
import { type DayRecord } from "../daily/contract.ts";
import { localDate } from "../daily/dates.ts";
import { mergeDayRecords } from "../daily/day-records.ts";
import { IdbDays } from "../daily/local.ts";
import { browserAgreement } from "./agreement.ts";
import { browserErasures } from "./erasures.ts";
import { type RemoteDays } from "./remote.ts";
import { DaysStore, type DaysStoreOptions } from "./store.ts";

mock.timers.enable({ apis: ["Date"], now: Date.parse("2027-03-01T12:00:00Z") });

const minute = 60_000;
const today = localDate();
const day = (minutes: number, goal = 30, met = minutes >= goal) =>
  ({ date: today, minutes, goal, met }) satisfies DayRecord;

/** The server as this browser's cookie sees it: one session, or nobody's. */
class Server implements RemoteDays {
  session: string | null = null;
  down = false;
  readonly days = new Map<string, DayRecord[]>();
  of = (id: string) => this.days.get(id) ?? [];
  async get(id: string) {
    if (this.down) return null;
    if (this.session == null) return "signed out" as const;
    return id === this.session
      ? structuredClone(this.of(id))
      : ("refused" as const);
  }
  async put(id: string, days: readonly DayRecord[]) {
    if (this.down) return null;
    if (this.session == null) return "signed out" as const;
    if (id !== this.session) return "refused" as const;
    this.days.set(id, mergeDayRecords(this.of(id), days));
    return this.of(id);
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

function browser(server: Server) {
  const storage = new IDBFactory();
  const marks = fakeStorage();
  for (const id of ["a", "b"]) browserAgreement(() => marks).give(id);
  const page = (id: string | null, options: DaysStoreOptions = {}) => {
    const store = new DaysStore({
      local: new IdbDays(storage),
      remote: server,
      agreement: browserAgreement(() => marks, fakeStorage),
      erasures: browserErasures(() => marks),
      account: () => (id == null ? null : { id, goal: 30 }),
      sendEveryMs: 60_000,
      leaveWithinMs: 50,
      kept: () => false,
      ...options,
    });
    open.push(store);
    return store;
  };
  return { storage, marks, page };
}

for (const [server, options] of [
  ["says no", {}],
  ["does not answer", { kept: () => true }],
  ["never answers", { kept: () => true }],
] as const) {
  test(`an earlier account's page takes no day of a guest when the server ${server}`, async () => {
    const remote = new Server();
    const { page } = browser(remote);
    const guest = page(null);
    await guest.load();
    await guest.setGoal(20);
    await guest.add(7 * minute);
    guest.close();

    remote.down = server === "does not answer";
    if (server === "never answers") remote.get = () => new Promise(() => {});
    const kept = page("a", options);
    await kept.load();
    isTrue(kept.view().moved, "it says it is out of date");
    deepEqual(kept.view().days, [day(7, 20)]);
    await kept.setGoal(30); // Its own settings are the earlier account's.
    await kept.add(minute);
    kept.close();

    const later = page(null);
    await later.load();
    deepEqual(later.view().days, [day(8, 20)]);
    equal(later.view().goal, 20);
  });
}

for (const down of [false, true]) {
  test(`an earlier account's page deletes no unsent day of the person signed in now, the server ${down ? "away" : "there"}`, async () => {
    const remote = new Server();
    remote.session = "b";
    const { page } = browser(remote);
    const b = page("b");
    await b.load();
    await b.add(9 * minute);
    deepEqual(remote.of("b"), [], "not sent yet");
    b.close();

    remote.down = down;
    const kept = page("a");
    await kept.load();
    isTrue(kept.view().moved);
    kept.close();
    remote.down = false;

    const again = page("b");
    await again.load();
    isFalse(again.view().moved);
    deepEqual(again.view().days, [day(9)]);
    deepEqual(remote.of("b"), [day(9)]);
    deepEqual(remote.of("a"), []);
  });
}

test("days of an account that is hidden here are left alone too", async () => {
  const remote = new Server();
  remote.session = "b";
  const { page } = browser(remote);
  const b = page("b");
  await b.load();
  await b.add(9 * minute);
  b.close();
  remote.session = null; // It ran out.
  const guest = page(null);
  await guest.load();
  guest.close();

  const kept = page("a");
  await kept.load();
  kept.close();
  remote.session = "b";
  const again = page("b");
  await again.load();
  deepEqual(again.view().days, [day(9)]);
});

test("the person who is signed in gets their days once the server says so, and no minute is lost", async () => {
  const remote = new Server();
  remote.days.set("a", [day(10)]);
  const { page } = browser(remote);
  const guest = page(null);
  await guest.load();
  await guest.setGoal(30);
  await guest.add(5 * minute);
  guest.close();

  remote.session = "a";
  remote.down = true;
  const a = page("a", { kept: () => true });
  await a.load();
  isTrue(a.view().moved);
  await a.add(8 * minute);
  remote.down = false;
  await a.sync();
  isFalse(a.view().moved);
  deepEqual(a.view().days, [day(13)]);
  deepEqual(remote.of("a"), [day(13)]);
});

test("days the server gave for one account never go to the one that signs in before they are used", async () => {
  const remote = new Server();
  remote.session = "a";
  remote.days.set("a", [day(40)]);
  const { page, storage } = browser(remote);
  /** Between this page's claim and its first read, somebody else signs in in another tab. */
  class Overtaken extends IdbDays {
    override async setOwner(...args: Parameters<IdbDays["setOwner"]>) {
      const state = await super.setOwner(...args);
      remote.session = "b";
      const b = page("b");
      await b.load();
      return state;
    }
  }
  const a = page("a", { local: new Overtaken(storage) });
  await a.load();
  await a.sync();
  isTrue(a.view().moved);
  deepEqual(remote.of("b"), []);
  deepEqual(remote.of("a"), [day(40)]);
  const b = page("b");
  await b.load();
  deepEqual(b.view().days, []);
});

for (const [when, hear] of [
  ["it is looked at again", (store: DaysStore) => store.sync()],
  ["it sends its minutes", (store: DaysStore) => store.flush()],
] as const) {
  test(`an open page whose session ran out lets go of the account when ${when}, and nothing is lost`, async () => {
    const remote = new Server();
    remote.session = "a";
    const { page, storage } = browser(remote);
    const a = page("a");
    await a.load();
    await a.add(10 * minute);
    await a.flush();
    await a.add(5 * minute);
    remote.session = null; // It ran out.
    await hear(a);
    isTrue(a.view().moved);
    deepEqual(a.view().days, [], "the account's days are not shown");

    await a.add(2 * minute);
    deepEqual(a.view().days, [day(2)], "typing counts for nobody's account");
    equal((await new IdbDays(storage).follow()).owner, null);
    deepEqual(remote.of("a"), [day(10)]);
    equal(await a.leave({ send: true, anyway: true }), "moved");
    a.close();

    remote.session = "a";
    const back = page("a");
    await back.load();
    isFalse(back.view().moved);
    deepEqual(back.view().days, [day(17)]);
    deepEqual(remote.of("a"), [day(17)]);
  });
}

test("a server that does not answer takes no day off an open page", async () => {
  const remote = new Server();
  remote.session = "a";
  const { page } = browser(remote);
  const a = page("a");
  await a.load();
  await a.add(5 * minute);
  remote.down = true;
  await a.sync();
  await a.flush();
  isFalse(a.view().moved);
  deepEqual(a.view().days, [day(5)]);
});

test("an erase that is still owed is done by an earlier account's page as well, before anything shows", async () => {
  const remote = new Server();
  remote.session = "b";
  const { page, marks } = browser(remote);
  const b = page("b");
  await b.load();
  await b.add(9 * minute);
  b.close();
  browserErasures(() => marks).add("b");
  remote.session = null;
  const kept = page("a");
  const shown: (readonly DayRecord[])[] = [];
  kept.subscribe(() => shown.push(kept.view().days));
  await kept.load();
  deepEqual(shown.flat(), []);
  deepEqual(browserErasures(() => marks).list(), []);
});

test("minutes typed before the goal was switched off are sent at Sign out, and those typed after it are asked about", async () => {
  const remote = new Server();
  remote.session = "a";
  const { page } = browser(remote);
  const a = page("a");
  await a.load();
  await a.add(12 * minute);
  await a.setGoal(0);
  equal(await a.leave({ send: true }), "left");
  deepEqual(remote.of("a"), [day(12)]);

  const b = page("a");
  await b.load();
  await b.setGoal(0);
  await b.add(3 * minute);
  equal(await b.leave({ send: true }), "unsent today");
  equal(b.view().days[0].minutes, 15, "nothing is erased");
  equal(await b.leave({ send: true, anyway: true }), "left");
});

for (const [what, date, goal] of [
  ["typed with the goal switched off", "2027-02-27", 0],
  ["typed before the goal was known", "2027-02-27", null],
  ["dated before the first day the account takes", "2026-12-01", 30],
] as const) {
  test(`Sign out asks about minutes of an earlier day ${what}`, async () => {
    const remote = new Server();
    remote.session = "a";
    const { page, storage } = browser(remote);
    const before = new IdbDays(storage, () => date);
    await before.setOwner("a", goal);
    await before.add(9 * minute);

    const a = page("a");
    await a.load();
    await a.add(5 * minute);
    equal(await a.leave({ send: true }), "unsent");
    deepEqual(remote.of("a"), [day(5)]);
    deepEqual(
      a.view().days.map(({ date, minutes }) => [date, minutes]),
      [
        [date, 9],
        [today, 5],
      ],
      "nothing is erased",
    );
    equal(await a.leave({ send: true, anyway: true }), "left");
    deepEqual(a.view().days, []);
  });
}

test("minutes that failed to send are asked about when the goal has been switched off since", async () => {
  const remote = new Server();
  remote.session = "a";
  const { page } = browser(remote);
  const a = page("a");
  await a.load();
  remote.down = true;
  await a.add(12 * minute);
  await a.setGoal(0);
  equal(await a.leave({ send: true }), "unsent today");
  await a.add(minute);
  equal(await a.leave({ send: true }), "unsent today");
  remote.down = false;
  await a.sync();
  deepEqual(remote.of("a"), [day(12)]);
});
