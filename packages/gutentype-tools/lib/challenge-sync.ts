import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { openPage, type Page } from "./browser.ts";
import { type Flow, Visit } from "./flows.ts";

/*
 * ISC-112 and ISC-131 in real browsers: one account, two browser contexts. The day records are put in the first
 * browser's own database, as typing leaves them there.
 */

type Day = {
  readonly date: string;
  readonly minutes: number;
  readonly goal: number;
  readonly met: boolean;
};

const goal = 20;

/** Run in the page: the browser's own time zone decides the date. */
const dateAgo = (days: number) => `(() => {
  const d = new Date();
  d.setDate(d.getDate() - ${days});
  const two = (n) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate());
})()`;

const day = async (
  page: Page,
  daysAgo: number,
  minutes: number,
): Promise<Day> => ({
  date: await page.evaluate<string>(dateAgo(daysAgo)),
  minutes,
  goal,
  met: minutes >= goal,
});

/** Runs `use(store of days, store of settings)` in the page's day database, made as the app makes it. */
const inDatabase = (mode: "readonly" | "readwrite", use: string) =>
  `new Promise((resolve, reject) => {
    const open = indexedDB.open("gutentype-daily", 1);
    open.onupgradeneeded = () => {
      open.result.createObjectStore("days", { keyPath: "date" });
      open.result.createObjectStore("settings");
    };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(["days", "settings"], "${mode}");
      const result = (${use})(tx.objectStore("days"), tx.objectStore("settings"));
      tx.oncomplete = () => { db.close(); resolve(result?.()); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  })`;

const typed = (days: readonly Day[]) =>
  inDatabase(
    "readwrite",
    `(store) => { for (const day of ${JSON.stringify(days)}) store.put(day); }`,
  );

/** The goal and the days this browser shows, as text to compare: oldest first, fields in one order. */
const shown = inDatabase(
  "readonly",
  `(store, settings) => {
    const days = store.getAll(), goal = settings.get("goal");
    return () => JSON.stringify({
      goal: goal.result,
      days: days.result.map(({ date, minutes, goal, met }) => ({ date, minutes, goal, met })),
    });
  }`,
);

const kept = `fetch("/_/gutentype/days").then((r) => r.json()).then(({ days }) => days.length)`;
const verses = `fetch("/_/gutentype/read?pack=bsb").then((r) => r.json()).then(({ rows }) => rows.length)`;
const sentence = `document.querySelector('[data-gt="days-sentence"]')`;

async function signIn(visit: Visit, token: string): Promise<void> {
  await visit.goTo(`/login/${token}`);
  const left = `location.pathname.startsWith("/login/") === false && document.readyState === "complete"`;
  await visit.pressButton("Sign in");
  await visit.page.until(left).catch(() => {
    throw new Error("Not so: the link signs in");
  });
}

export const syncFlows: readonly Flow[] = [
  {
    id: "challenge-sync",
    address: "/account",
    reach:
      "Sign in on two browsers with one account that agreed to the sentence before it named days, with days typed on both.",
    can: "Read the sentence, agree, and find the same days and the same daily goal on the other browser.",
    proof:
      "No day leaves the browser before I agree is pressed. Then both browsers hold the same days, the larger minutes for a day they share, and the same goal and verse; the second is not asked. Deleting the account signs both out.",
    fresh: true,
    signsIn: true,
    run: async (visit, out) => {
      const { page, width } = visit;
      await visit.goTo("/robots.txt");
      const [three, two, one, oneMore] = [
        await day(page, 3, 31),
        await day(page, 2, 25),
        await day(page, 1, 12),
        await day(page, 1, 22.5),
      ];
      await page.evaluate(typed([three, two, one]));
      await signIn(visit, visit.token!);
      await visit.check(
        "the goal is saved with the account's settings",
        `fetch("/_/sync/settings", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: '{"lesson.dailyGoal":${goal}}',
        }).then((r) => r.ok)`,
      );

      await visit.goTo("/account");
      await visit.sees("on which days and for how many minutes you typed");
      await visit.check(
        "no day has left the browser",
        `${kept}.then((n) => n === 0)`,
      );
      await writeFile(
        join(out, `challenge-sync-sentence-${width}.png`),
        await page.screenshot({ full: true }),
      );
      await visit.pressButton("I agree");
      await visit.check("the days are kept", `${kept}.then((n) => n === 3)`);
      await visit.check("the sentence is gone", `${sentence} == null`);

      await visit.goTo("/read/3-john/1");
      await visit.startTyping();
      await visit.typeKeys(await visit.keys());
      await visit.check("the verse is kept", `${verses}.then((n) => n === 1)`);

      const other = new Visit(
        await openPage(page.connection, { width, height: 900 }),
        visit.origin,
        width,
        await visit.newToken!(),
      );
      let done = false;
      try {
        await other.goTo("/robots.txt");
        await other.page.evaluate(typed([oneMore]));
        await signIn(other, other.token!);
        await other.goTo("/account");
        await other.sees("Signed in as");
        const same = JSON.stringify({ goal, days: [three, two, oneMore] });
        await other.check(
          "the second browser has the merged days and the goal",
          `${shown}.then((text) => text === ${JSON.stringify(same)})`,
        );
        await other.check("it is not asked", `${sentence} == null`);
        await other.check("it has the verse", `${verses}.then((n) => n === 1)`);
        await visit.goTo("/account");
        await visit.check(
          "the first browser has the same",
          `${shown}.then((text) => text === ${JSON.stringify(same)})`,
        );
        done = true;
      } finally {
        if (!done) await other.page.close();
      }

      return async () => {
        try {
          await page.evaluate("window.confirm = () => true");
          await visit.pressButton("Delete account");
          await visit.check(
            "the account page is left",
            `location.pathname !== "/account"`,
          );
          for (const each of [visit, other]) {
            await each.check(
              "the days are gone with the account",
              `fetch("/_/gutentype/days").then((r) => r.status === 403)`,
            );
          }
        } finally {
          await other.page.close();
        }
      };
    },
  },
];
