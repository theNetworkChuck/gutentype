import { type Flow, type Visit } from "./flows.ts";
import { pictures } from "./front-flows.ts";

/* Profile's twelve weeks and the three streak numbers beside them (ISC-107), without hue too (ISC-86). */

/** The page's own clock, sixty-six days in: records begin on 2026-12-28 and nobody can wait. */
const clock = `(() => {
  const RealDate = Date;
  const shift = new RealDate(2027, 2, 3, 12).getTime() - RealDate.now();
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      if (args.length > 0) super(...args);
      else super(RealDate.now() + shift);
    }
    static now() {
      return RealDate.now() + shift;
    }
  };
})()`;

/** From 2026-12-28 to today: a goal met, typing short of it, or none. */
const history =
  "MMMMMMM-MMSM--MMMMMMMMMMMMMMSMMM-MMMMMS-MMMMSMM-MMMS-MMMMMMMMMMMMS";

const records = [...history].flatMap((mark, i) => {
  const minutes = mark === "M" ? 30 + ((i * 7) % 11) : 8 + ((i * 5) % 14);
  const date = new Date(Date.UTC(2026, 11, 28 + i)).toISOString().slice(0, 10);
  return mark === "-" ? [] : [{ date, minutes, goal: 30, met: mark === "M" }];
});

const seed = (goal: number) => `new Promise((resolve, reject) => {
  const open = indexedDB.open("gutentype-daily");
  open.onupgradeneeded = () => {
    open.result.createObjectStore("days", { keyPath: "date" });
    open.result.createObjectStore("settings");
  };
  open.onerror = () => reject(open.error);
  open.onsuccess = () => {
    const tx = open.result.transaction(["days", "settings"], "readwrite");
    for (const day of ${JSON.stringify(records)}) tx.objectStore("days").put(day);
    tx.objectStore("settings").put(${goal}, "goal");
    tx.oncomplete = () => { open.result.close(); resolve(); };
    tx.onabort = () => reject(tx.error);
  };
})`;

export type StreakStanding = {
  /** "2027-03-02 met 33", every day of the calendar. */
  readonly days: readonly string[];
  /** Current, longest and total, as the page words them. */
  readonly numbers: readonly string[];
};

/** What Profile shows; null until the days are read. */
export const streakStanding = `(() => {
  const days = [...document.querySelectorAll('[data-gt="calendar"] [data-date]')];
  if (days.length === 0) return null;
  return {
    days: days.map(({ dataset }) => [dataset.date, dataset.day, dataset.minutes].join(" ")),
    numbers: [...document.querySelectorAll("[data-gt-streak]")].map((e) => e.textContent),
  };
})()`;

export function same(what: string, got: unknown, wanted: unknown): void {
  const [a, b] = [got, wanted].map((value) => JSON.stringify(value));
  if (a !== b) throw new Error(`Not so: ${what} (${a}, not ${b})`);
}

async function open(visit: Visit): Promise<StreakStanding> {
  await visit.goTo("/profile");
  return await visit.page.until<StreakStanding>(streakStanding);
}

const tally = ({ days }: StreakStanding) =>
  Object.fromEntries(
    ["met", "short", "none"].map((state) => [
      state,
      days.filter((day) => day.split(" ")[1] === state).length,
    ]),
  );

/** A real key, by its name. */
async function key(visit: Visit, name: string, code: number): Promise<void> {
  for (const type of ["rawKeyDown", "keyUp"]) {
    await visit.page.call("Input.dispatchKeyEvent", {
      type,
      key: name,
      code: name,
      windowsVirtualKeyCode: code,
    });
  }
}

const focused = `document.activeElement.closest('[data-gt="calendar"]') && document.activeElement.ariaLabel`;

async function seeded(visit: Visit, goal: number): Promise<StreakStanding> {
  await visit.page.call("Page.addScriptToEvaluateOnNewDocument", {
    source: clock,
  });
  await visit.goTo("/robots.txt");
  await visit.page.evaluate(seed(goal));
  return await open(visit);
}

export const profileStreakFlows: readonly Flow[] = [
  {
    id: "profile-streak",
    address: "/profile",
    reach:
      "Press Profile in the nav, sixty-six days after records began, with days typed on fifty-nine of them.",
    can: "See each day of the last twelve weeks as goal met, typed but short, or no typing, and the current streak, the longest and the days met; go from day to day with the arrow keys and read each one's date and state.",
    proof:
      "81 days up to today, 53 of them met, 6 short and 22 without typing, the 15 from before records began among those; 12 days in a row, 14 the longest, 53 in total. Tab reaches the calendar, and each arrow key's day is written out under it with its date and its state.",
    fresh: true,
    run: async (visit, out) => {
      const standing = await seeded(visit, 30);
      same("81 days", standing.days.length, 81);
      same("the three states", tally(standing), {
        met: 53,
        short: 6,
        none: 22,
      });
      same("the three numbers", standing.numbers, [
        "12 days",
        "14 days",
        "53 in total",
      ]);
      await visit.check(
        "each state has a mark of its own",
        `(() => {
          const marks = (state) => [...new Set([...document.querySelectorAll('[data-date][data-day="' + state + '"]')].map((e) => e.querySelector("[aria-hidden]").dataset.sym ?? "dash"))].join();
          return marks("met") === "tick" && marks("short") === "half" && marks("none") === "dash";
        })()`,
      );
      let presses = 0;
      while (!(await visit.page.evaluate(focused))) {
        if (++presses > 60) throw new Error("Not so: Tab reaches the calendar");
        await key(visit, "Tab", 9);
      }
      for (const [name, code, wanted] of [
        [
          "ArrowUp",
          38,
          "Wednesday, February 24, 2027: goal met, \\\\d+ minutes",
        ],
        ["Home", 36, "Sunday, February 21, 2027: goal met, \\\\d+ minutes"],
        ["ArrowUp", 38, "Sunday, February 14, 2027: goal met, \\\\d+ minutes"],
        [
          "ArrowRight",
          39,
          "Monday, February 15, 2027: goal met, \\\\d+ minutes",
        ],
        [
          "ArrowRight",
          39,
          "Tuesday, February 16, 2027: goal met, \\\\d+ minutes",
        ],
        [
          "ArrowRight",
          39,
          "Wednesday, February 17, 2027: typed, short of the goal, \\\\d+ minutes",
        ],
        ["ArrowRight", 39, "Thursday, February 18, 2027: no typing"],
      ] as const) {
        await key(visit, name, code);
        await visit.check(
          `${name} goes to ${wanted}`,
          `new RegExp("^${wanted}$").test(${focused}) && document.querySelector('[data-gt="calendar-day"]').innerText.includes(document.activeElement.ariaLabel)`,
        );
      }
      await pictures(visit, out, "profile-streak");
    },
  },
  {
    id: "profile-streak-goal-off",
    address: "/profile",
    reach: "The same days, with the daily goal set to zero.",
    can: "See the days typed.",
    proof:
      "The calendar has the same days; no streak and no number is shown, and nothing says a day was short.",
    fresh: true,
    run: async (visit, out) => {
      const standing = await seeded(visit, 0);
      same("the days typed", tally(standing), { met: 53, short: 6, none: 22 });
      same("no number", standing.numbers, []);
      await visit.sees("The daily goal is off, so no streak is counted.");
      await visit.check(
        "no streak and nothing short",
        `!/day streak|short of/i.test(document.body.innerText)`,
      );
      await pictures(visit, out, "profile-streak-goal-off");
    },
  },
  {
    id: "profile-streak-new",
    address: "/profile",
    reach: "Press Profile in a browser that has never typed.",
    can: "See twelve empty weeks.",
    proof:
      "Every day says no typing, the days from before records began too; 0, 0 and 0.",
    fresh: true,
    run: async (visit, out) => {
      const standing = await open(visit);
      const { met, short } = tally(standing);
      same("nothing typed", [met, short], [0, 0]);
      same("three zeros", standing.numbers, ["0 days", "0 days", "0 in total"]);
      await pictures(visit, out, "profile-streak-new");
    },
  },
];
