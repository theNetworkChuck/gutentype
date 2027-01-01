/* ISC-103, ISC-104, ISC-106 and ISC-111: today on the typing screens and beside Continue. */
import { afterEach, test } from "node:test";
import { act, cleanup, render } from "@testing-library/react";
import { equal, isNull, isTrue } from "rich-assert";
import { type DayRecord } from "./daily/contract.ts";
import { localDate } from "./daily/dates.ts";
import { IdbDays } from "./daily/local.ts";
import { type RemoteDays } from "./days/remote.ts";
import {
  type DaysAccount,
  DaysStore,
  type DaysStoreOptions,
} from "./days/store.ts";
import { TodayLine, TodaySide, useDailyGoal } from "./today.tsx";

const minute = 60_000;
const nobody: RemoteDays = {
  get: async () => null,
  put: async () => null,
};

const open: DaysStore[] = [];
afterEach(() => {
  cleanup();
  for (const store of open.splice(0)) store.close();
});

function page(storage: IDBFactory | null, options: DaysStoreOptions = {}) {
  const store = new DaysStore({
    local: new IdbDays(storage),
    remote: nobody,
    account: () => null,
    ...options,
  });
  open.push(store);
  return store;
}

/** A page as Learn and Read make it: the goal of the settings, and the line under the typing. */
async function show(store: DaysStore, goal: number | null = 30) {
  const settings = {
    toJSON: () => (goal == null ? {} : { "lesson.dailyGoal": goal }),
  };
  const Page = () => {
    useDailyGoal(settings, null, store);
    return (
      <>
        <TodayLine id="here" store={store} />
        <TodaySide store={store} />
      </>
    );
  };
  const r = render(<Page />);
  await act(async () => {
    await store.setGoal(goal ?? 30);
  });
  const one = (name: string) =>
    r.container.querySelector<HTMLElement>(`[data-gt=${name}]`);
  return {
    unmount: r.unmount,
    one,
    type: (minutes: number) => act(() => store.add(minutes * minute)),
    words: (name: string) =>
      one(name)?.textContent?.replace(/\s+/g, " ").trim() ?? null,
  };
}

test("the moment the goal is met by typing the line says so once, with the new streak", async () => {
  const storage = new IDBFactory();
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const local = new IdbDays(storage);
  const before = { date: localDate(yesterday), minutes: 31, goal: 30 };
  await local.put([{ ...before, met: true }]);

  const p = await show(page(storage));
  equal(p.words("today"), "0 of 5 verses todayStreak: 1 day");
  equal(p.one("today")!.id, "here");
  equal(p.words("goal-met"), "");
  await p.type(29.99);
  equal(p.one("today")!.dataset.now, "false");
  equal(p.words("today"), "29 of 30 minutes todayStreak: 1 day");
  const line = p.one("today");
  await p.type(0.02);
  equal(p.one("today")!.dataset.now, "true");
  equal(p.one("today"), line, "the same line, not another box");
  equal(p.words("today"), "Goal met: 30 minutes todayStreak: 2 days");
  equal(p.words("goal-met"), "Goal met. Streak: 2 days.");
  await p.type(3);
  equal(p.words("goal-met"), "Goal met. Streak: 2 days.", "typing goes on");
  equal(p.words("today-side"), "2 days in a row Goal met: 33 minutes today");
  p.unmount();

  const reloaded = await show(page(storage));
  equal(reloaded.words("today"), "Goal met: 33 minutes todayStreak: 2 days");
  equal(reloaded.one("today")!.dataset.now, "false");
  await reloaded.type(5);
  equal(reloaded.words("goal-met"), "", "once that day");
});

test("the fifth verse of the day meets the goal and says so, whatever the minutes (ISC-213)", async () => {
  const storage = new IDBFactory();
  const store = page(storage);
  const p = await show(store);
  const verses = (count: number) =>
    act(() => store.setVerses({ date: localDate(), count }));
  await verses(4);
  equal(p.words("today"), "4 of 5 verses todayStreak: 0 days");
  equal(store.view().days.length, 0, "no day is made of four");
  await verses(5);
  equal(p.words("today"), "Goal met: 5 verses todayStreak: 1 day");
  equal(p.words("goal-met"), "Goal met. Streak: 1 day.");
  equal(store.view().days[0].minutes, 0);
  p.unmount();

  const again = page(storage);
  const reloaded = await show(again);
  await act(() => again.setVerses({ date: localDate(), count: 6 }));
  equal(reloaded.words("today"), "Goal met: 6 verses todayStreak: 1 day");
  equal(reloaded.words("goal-met"), "", "once that day");
});

test("verses counted before the goal is known, or from elsewhere, count and are not announced; with the goal off they do not", async () => {
  const early = page(new IDBFactory());
  await early.setVerses({ date: localDate(), count: 7 });
  const p = await show(early);
  equal(p.words("today"), "Goal met: 7 verses todayStreak: 1 day");
  equal(p.words("goal-met"), "");
  p.unmount();

  const off = page(new IDBFactory());
  await off.setGoal(0);
  await off.setVerses({ date: localDate(), count: 7 });
  equal(off.view().days.length, 0);
});

test("the notice goes with the page that was left", async () => {
  const store = page(new IDBFactory());
  const p = await show(store);
  await p.type(30);
  equal(p.one("today")!.dataset.now, "true");
  p.unmount();
  const next = await show(store);
  equal(next.one("today")!.dataset.now, "false");
});

test("a met day that came by sync, from another tab or by a lower goal is not announced", async () => {
  const account: DaysAccount = { id: "a", email: "a", google: false, goal: 30 };
  const theirs: DayRecord[] = [
    { date: localDate(), minutes: 40, goal: 30, met: true },
  ];
  const synced = await show(
    page(new IDBFactory(), {
      account: () => account,
      remote: { get: async () => theirs, put: async () => theirs },
    }),
  );
  await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
  equal(synced.words("today"), "Goal met: 40 minutes todayStreak: 1 day");
  await synced.type(1);
  equal(synced.one("today")!.dataset.now, "false");
  synced.unmount();

  const lowered = await show(page(new IDBFactory()));
  await lowered.type(12);
  lowered.unmount();
  const store = open.at(-1)!;
  const p = await show(store, 10);
  equal(p.words("today"), "Goal met: 12 minutes todayStreak: 1 day");
  equal(p.one("today")!.dataset.now, "false");
});

test("no goal: no bar, no streak and no notice, and the minutes still count", async () => {
  const store = page(new IDBFactory());
  const p = await show(store, 0);
  await p.type(45);
  isNull(p.one("today"));
  isNull(p.one("today-side"));
  equal(p.words("goal-met"), "");
  equal(store.view().days[0].minutes, 45);
});

test("a goal nobody changed is the default one", async () => {
  const p = await show(page(new IDBFactory()), null);
  equal(p.words("today"), "0 of 5 verses todayStreak: 0 days");
  equal(p.words("today-side"), "No streak yet0 of 5 verses today");
});

test("before the days are read their place is kept and nothing is claimed", () => {
  const store = page(new IDBFactory());
  const r = render(<TodaySide store={store} />);
  const side = r.container.querySelector("[data-gt=today-side]")!;
  equal(side.getAttribute("aria-busy"), "true");
  equal(side.textContent!.trim(), "");
});

test("the place is kept until the goal is known, so that nothing beside it moves", async () => {
  const store = page(new IDBFactory());
  const r = render(<TodaySide store={store} />);
  await act(() => store.load());
  equal(
    r.container
      .querySelector("[data-gt=today-side]")
      ?.getAttribute("aria-busy"),
    "true",
  );
  await act(() => store.setGoal(0));
  isNull(r.container.querySelector("[data-gt=today-side]"));
});

test("a browser that keeps nothing is said to, in one line", async () => {
  const kept = await show(page(new IDBFactory()));
  isNull(kept.one("days-temporary"));
  kept.unmount();
  const p = await show(page(null));
  await p.type(3);
  isTrue(p.words("days-temporary")!.startsWith("This browser is not saving"));
  equal(p.words("today"), "3 of 30 minutes todayStreak: 0 days");
});

test("a page that is out of date says so under the typing, and offers a new one", async () => {
  const storage = new IDBFactory();
  const guest = await show(page(storage), 20);
  await guest.type(5);
  guest.unmount();
  const p = await show(
    page(storage, {
      account: () => ({ id: "a", email: "a@b", google: false, goal: 30 }),
      remote: { ...nobody, get: async () => "signed out" },
    }),
  );
  isTrue(p.words("days-moved")!.startsWith("This page is out of date."));
  equal(
    p.one("days-moved")!.querySelector("button")!.textContent,
    "Load the page again",
  );
  await p.type(1);
  equal(
    p.words("today"),
    "6 of 20 minutes todayStreak: 0 days",
    "typing still counts, for whoever it is",
  );
});
