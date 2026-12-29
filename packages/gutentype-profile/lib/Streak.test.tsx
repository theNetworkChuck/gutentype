/*
 * ISC-107: the last twelve weeks as three states told apart without colour, each day named to the keyboard and to a
 * screen reader, beside the three streak numbers; and, on the page, what a goal of zero and a browser that stores
 * nothing look like. The dates are the store's own: nothing here fakes a record's shape.
 */
import { afterEach, mock, test } from "node:test";
import {
  AccountDays,
  browserAgreement,
  type DayRecord,
  DaysStore,
  type DaysStoreOptions,
  goalCopy,
  IdbDays,
} from "@gutentype/challenge";
import { FakeIntlProvider } from "@keybr/intl";
import { type PageData, PageDataContext } from "@keybr/pages-shared";
import { FakeSettingsContext, Settings } from "@keybr/settings";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { deepEqual, equal, isFalse, isNull, isTrue } from "rich-assert";
import { calendar, calendarWeeks } from "./calendar.ts";
import { StreakSection } from "./Streak.tsx";
import { dayLabel, streakCopy } from "./streak-copy.ts";

// A Wednesday, at noon in every zone a test runs in.
mock.timers.enable({ apis: ["Date"], now: new Date(2027, 2, 3, 12) });
const today = "2027-03-03";

const day = (date: string, minutes: number, goal = 30): DayRecord => ({
  date,
  minutes,
  goal,
  met: goal > 0 && minutes >= goal,
});

const history = [
  day("2026-12-28", 31), // The first day there is.
  day("2026-12-29", 30),
  day("2026-12-30", 45.5),
  day("2026-12-31", 12),
  day("2027-03-01", 30),
  day("2027-03-02", 33),
  day("2027-03-03", 0.4),
];

const open: DaysStore[] = [];
afterEach(() => {
  cleanup();
  for (const store of open.splice(0)) store.close();
});

async function show({
  days = history,
  goal = 30,
  user = null,
  loaded = true,
  ...options
}: {
  days?: readonly DayRecord[];
  goal?: number;
  user?: { id: string; email: string } | null;
  /** False: the server keeps the store waiting, and only this browser's days are read. */
  loaded?: boolean;
} & DaysStoreOptions = {}) {
  const local = options.local ?? new IdbDays(new IDBFactory());
  await local.setOwner(null);
  await local.setGoal(goal);
  await local.put(days, null);
  const store = new DaysStore({
    local,
    remote: { get: async () => null, put: async () => null },
    agreement: browserAgreement(
      () => null,
      () => null,
    ),
    account: () => null,
    ...options,
  });
  open.push(store);
  const account = new AccountDays(options.remote);
  const r = render(
    <FakeIntlProvider>
      <PageDataContext.Provider value={{ user } as PageData}>
        <FakeSettingsContext
          initialSettings={new Settings({ "lesson.dailyGoal": goal } as never)}
        >
          <StreakSection store={store} account={account} />
        </FakeSettingsContext>
      </PageDataContext.Provider>
    </FakeIntlProvider>,
  );
  const before = r.container.innerHTML;
  await act(async () => {
    if (loaded) await store.load();
    else while (store.view().pending) await new Promise(setImmediate);
  });
  return { page: r.container, before, store };
}

const cells = (page: Element) => [
  ...page.querySelectorAll<HTMLElement>("[data-date]"),
];
const cellOf = (page: Element, date: string) =>
  page.querySelector<HTMLElement>(`[data-date="${date}"]`)!;
const numbers = (page: Element) =>
  Object.fromEntries(
    [...page.querySelectorAll<HTMLElement>("[data-gt-streak]")].map((dd) => [
      dd.dataset.gtStreak,
      dd.textContent,
    ]),
  );

test("twelve weeks of seven days, Sunday first, the last one this week's", () => {
  const weeks = calendar(history, 30, today);
  equal(weeks.length, calendarWeeks);
  isTrue(weeks.every((week) => week.length === 7));
  equal(weeks[0][0].date, "2026-12-13");
  equal(weeks[11][0].date, "2027-02-28");
  const all = weeks.flat();
  deepEqual(
    all.map(({ date }) => date),
    [...new Set(all.map(({ date }) => date))].sort(),
  );
  // Thursday to Saturday have not come yet.
  deepEqual(
    all.filter(({ state }) => state == null).map(({ date }) => date),
    ["2027-03-04", "2027-03-05", "2027-03-06"],
  );
  // No record could have been made on these.
  isTrue(
    all.filter((d) => d.date < "2026-12-28").every((d) => d.state === "none"),
  );
});

test("the weeks go on in step over a change of the clocks and on every day of the week", () => {
  for (const now of ["2027-03-14", "2027-11-07", "2028-02-29", "2027-01-02"]) {
    const all = calendar([], 30, now).flat();
    equal(all.length, 84);
    equal(new Date(all[0].date).getUTCDay(), 0);
    isTrue(all.slice(77).some(({ date }) => date === now));
    all.slice(1).forEach(({ date }, i) => {
      equal(Date.parse(date) - Date.parse(all[i].date), 86_400_000);
    });
  }
});

test("a day typed ahead of the clock, after a flight west, is in the calendar as it is in the streak", () => {
  // A Saturday: the next day begins another week.
  const all = calendar([day("2027-03-07", 30)], 30, "2027-03-06").flat();
  equal(all.length, 84);
  equal(all.find(({ date }) => date === "2027-03-07")!.state, "met");
  equal(all.find(({ today }) => today)!.date, "2027-03-06");
});

test("today is judged by the goal of now, a day that is over by its own", () => {
  const states = (goal: number) => {
    const all = calendar(
      [day("2027-03-02", 12), day(today, 12)],
      goal,
      today,
    ).flat();
    return ["2027-03-02", today].map(
      (date) => all.find((d) => d.date === date)!.state,
    );
  };
  deepEqual(states(30), ["short", "short"]);
  deepEqual(states(10), ["short", "met"]);
});

test("each day has one of three marks, its date and its state in words", async () => {
  const { page } = await show();
  equal(cells(page).length, 81);
  const looks = new Map<string, Set<string>>();
  for (const cell of cells(page)) {
    const marks = cell.querySelectorAll("[aria-hidden]");
    equal(marks.length, 1);
    const look = (marks[0] as HTMLElement).dataset.sym ?? "dash";
    const { day: state } = cell.dataset;
    looks.set(state!, (looks.get(state!) ?? new Set()).add(look));
  }
  deepEqual(Object.fromEntries([...looks].map(([k, v]) => [k, [...v]])), {
    none: ["dash"],
    met: ["tick"],
    short: ["half"],
  });
  const label = (date: string) => cellOf(page, date).getAttribute("aria-label");
  equal(
    label("2026-12-27"),
    "Sunday, December 27, 2026: no typing",
    "before records began",
  );
  equal(label("2026-12-28"), "Monday, December 28, 2026: goal met, 31 minutes");
  equal(
    label("2026-12-30"),
    "Wednesday, December 30, 2026: goal met, 45 minutes",
  );
  equal(
    label("2026-12-31"),
    "Thursday, December 31, 2026: typed, short of the goal, 12 minutes",
  );
  equal(
    label(today),
    "Wednesday, March 3, 2027 (today): typed, short of the goal, less than a minute",
  );
  deepEqual(
    [...page.querySelectorAll(".gt-legend li")].map((li) => li.textContent),
    ["goal met", "typed, short of the goal", "no typing"],
  );
});

test("the three numbers are the streak's own", async () => {
  const { page } = await show();
  deepEqual(numbers(page), {
    current: "2 days",
    longest: "3 days",
    total: "5 in total",
  });
  equal(page.querySelectorAll('[data-day="met"]').length, 5);
});

test("before the days are read there is no state and no number", async () => {
  const { before } = await show();
  const page = document.createElement("div");
  page.innerHTML = before;
  equal(cells(page).length, 0);
  deepEqual(numbers(page), {});
  isTrue(page.textContent!.includes(streakCopy.loading));
  isFalse(/\d days?\b|in total/.test(page.textContent!));
});

test("the keyboard reaches every day from one Tab stop, and the day it is on is written out", async () => {
  const { page } = await show();
  const stops = () => cells(page).filter((cell) => cell.tabIndex === 0);
  const words = () =>
    page.querySelector('[data-gt="calendar-day"] span')!.textContent;
  deepEqual(
    stops().map(({ dataset }) => dataset.date),
    [today],
  );
  act(() => {
    stops()[0].focus();
  });
  const press = (key: string) => {
    fireEvent.keyDown(document.activeElement!, { key });
    equal(document.activeElement, stops()[0]);
    equal(stops().length, 1);
    equal(words(), document.activeElement!.getAttribute("aria-label"));
    return (document.activeElement as HTMLElement).dataset.date;
  };
  equal(press("ArrowRight"), today, "no day after today");
  equal(press("ArrowDown"), today);
  equal(press("End"), today);
  equal(press("Home"), "2027-02-28");
  equal(press("ArrowUp"), "2027-02-21");
  equal(press("End"), "2027-02-27");
  equal(press("ArrowRight"), "2027-02-28");
  equal(press("ArrowDown"), "2027-02-28", "Sunday next week has not come");
  const seen = new Set<string>();
  for (let i = 0; i < 90; i++) seen.add(press("ArrowLeft")!);
  seen.add(today).add("2027-03-01").add("2027-03-02").add("2027-02-28");
  equal(seen.size, 81);
  equal(document.activeElement, cells(page)[0]);
});

test("the pointer writes a day out, and the arrow keys still go from the day with the focus", async () => {
  const { page } = await show();
  const words = () =>
    page.querySelector('[data-gt="calendar-day"] span')!.textContent;
  const label = (date: string) => cellOf(page, date).getAttribute("aria-label");
  act(() => {
    cellOf(page, "2027-03-01").focus();
  });
  fireEvent.pointerEnter(cellOf(page, "2027-02-10"));
  equal(words(), label("2027-02-10"));
  equal(document.activeElement, cellOf(page, "2027-03-01"));
  fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
  equal(document.activeElement, cellOf(page, "2027-03-02"));
  equal(words(), label("2027-03-02"));
});

test("a daily goal of zero: no streak, and the days typed are still there", async () => {
  const { page } = await show({
    goal: 0,
    days: [day("2027-03-01", 30), day("2027-03-02", 8, 0)],
  });
  deepEqual(numbers(page), {});
  isTrue(page.textContent!.includes(streakCopy.goalOff));
  equal(cellOf(page, "2027-03-01").dataset.day, "met");
  equal(
    cellOf(page, "2027-03-02").getAttribute("aria-label"),
    "Tuesday, March 2, 2027: typed, 8 minutes",
  );
  isFalse(page.textContent!.includes("short"));
});

test("a browser where nobody has typed: every day without typing, three zeros", async () => {
  const { page } = await show({ days: [] });
  isTrue(cells(page).every(({ dataset }) => dataset.day === "none"));
  deepEqual(numbers(page), {
    current: "0 days",
    longest: "0 days",
    total: "0 in total",
  });
});

test("a minute typed while the page is open is in the calendar and the numbers at once", async () => {
  const { page, store } = await show();
  await act(() => store.add(30 * 60_000));
  equal(cellOf(page, today).dataset.day, "met");
  equal(numbers(page).current, "3 days");
});

test("a browser that stores nothing: the page says that today's typing may not be kept", async () => {
  isNull((await show()).page.querySelector('[role="status"]'));
  cleanup();
  const { page } = await show({ local: new IdbDays(null) });
  equal(
    page.querySelector('[role="status"]')!.textContent,
    streakCopy.temporary,
  );
});

const user = { id: "u1", email: "person@example.com" };

/** Signed in, in a browser that has none of the account's days; the person has agreed before, as on the form. */
const signedIn = (
  get: () => Promise<readonly DayRecord[] | "signed out" | null>,
) => ({
  user,
  account: () => ({ ...user, goal: 30 }),
  agreement: { ...browserAgreement(() => null), has: () => true },
  remote: { get, put: async () => null },
  days: [],
});

const nothingCounted = (page: Element) => {
  equal(cells(page).length, 0, "no day says that nothing was typed");
  deepEqual(numbers(page), {});
  isFalse(/\d days?\b|in total/.test(page.textContent!));
};

test("signed in, no day and no number until the server has said which days the account has", async () => {
  const answers: ((days: readonly DayRecord[]) => void)[] = [];
  const { page } = await show({
    ...signedIn(() => new Promise((resolve) => void answers.push(resolve))),
    loaded: false,
  });
  nothingCounted(page);
  isTrue(page.textContent!.includes(streakCopy.loading));
  equal(
    page.querySelector('[data-gt="calendar"]')!.getAttribute("aria-busy"),
    "true",
  );
  await act(async () => {
    for (const answer of answers) answer(history);
  });
  deepEqual(numbers(page), {
    current: "2 days",
    longest: "3 days",
    total: "5 in total",
  });
  equal(cellOf(page, today).dataset.day, "short");
});

test("signed in, and the server does not answer: the page says so, counts nothing, and asks again", async () => {
  let days: readonly DayRecord[] | null = null;
  const { page } = await show(signedIn(async () => days));
  nothingCounted(page);
  isTrue(page.textContent!.includes(streakCopy.unknown));
  isFalse(page.textContent!.includes(streakCopy.loading));
  const notice = page.querySelector('[role="status"]')!;
  equal(notice.querySelector("p")!.textContent, streakCopy.notRead);
  days = history;
  await act(async () => {
    fireEvent.click(notice.querySelector("button")!);
  });
  equal(numbers(page).total, "5 in total");
  isNull(page.querySelector('[role="status"]'));
});

test("a page whose session has ended says that, and offers no question the server cannot answer", async () => {
  /** A page the browser kept, and no other since the session ended: the days here are still the account's. */
  class Theirs extends IdbDays {
    override binding = async () => "nothing" as const;
  }
  const { page } = await show({
    ...signedIn(async () => "signed out"),
    local: new Theirs(new IDBFactory()),
  });
  nothingCounted(page);
  const notice = page.querySelector('[role="status"]')!;
  equal(notice.querySelector("p")!.textContent, streakCopy.signedOut);
  deepEqual(
    [...notice.querySelectorAll("button")].map((b) => b.textContent),
    [goalCopy.reload],
  );
});

test("signed in, the days of the account and those of this browser are counted together", async () => {
  const { page } = await show({
    ...signedIn(async () => history),
    days: [day("2027-02-28", 30)],
  });
  equal(numbers(page).total, "6 in total");
  equal(numbers(page).current, "3 days");
});

test("a page whose person is not the one signed in any more says so", async () => {
  const { page } = await show({
    user,
    account: () => user as never,
    remote: { get: async () => "refused", put: async () => "refused" },
  });
  nothingCounted(page);
  equal(
    page.querySelector('[role="status"] p')!.textContent,
    goalCopy.moved(user.email),
  );
});

test("ISC-115: a day off resets the count and keeps the longest streak without a warning", async () => {
  const { page } = await show({
    days: [day("2027-02-28", 30), day("2027-03-01", 30)],
  });
  deepEqual(numbers(page), {
    current: "0 days",
    longest: "2 days",
    total: "2 in total",
  });
  isNull(page.querySelector('[role="status"], [role="alert"]'));
  isFalse(
    /\b(missed|lost|broke|broken|failed|behind)\b/i.test(page.textContent!),
  );
});

test("ISC-115, ISC-116: no levels, badges, points, scolding or preaching in the streak", () => {
  const all = [
    ...Object.values(streakCopy).flat().map(String),
    ...calendar(history, 30, today)
      .flat()
      .map((d) => dayLabel(d, 30)),
  ];
  deepEqual(
    all.filter((text) =>
      /\b(level|point|badge|missed|lost|broke|failed|behind|should|don't|pray|church|god|lord|bless|faith)\w*/i.test(
        text,
      ),
    ),
    [],
  );
  deepEqual(
    all.filter((text) => /\b(rank|score|leaderboard)\w*/i.test(text)),
    [],
    "the score and rank belong to the Bible readout, never the streak",
  );
});
