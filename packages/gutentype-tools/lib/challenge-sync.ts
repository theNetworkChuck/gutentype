import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { accountHeader } from "@gutentype/content";
import { openPage, Page } from "./browser.ts";
import { type Flow, Visit } from "./flows.ts";
import { same, type StreakStanding, streakStanding } from "./profile-streak.ts";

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

/** `firstDailyDate` of the challenge package: the server takes no day before it. */
const launch = "2026-12-28";

const goal = 20;

/** Both browsers are where the date changes first, whatever the zone of the computer this runs on. */
export const timezoneId = "Pacific/Kiritimati";

export const day = (daysAgo: number, minutes: number): Day => ({
  date: new Date(Date.now() - daysAgo * 86_400_000).toLocaleDateString(
    "sv-SE", // Year, month and day, with dashes.
    { timeZone: timezoneId },
  ),
  minutes,
  goal,
  met: minutes >= goal,
});

/** Runs `use(store of days, store of settings)` in the page's day database: whatever version it has, or a new one of the first. */
export const inDatabase = (mode: "readonly" | "readwrite", use: string) =>
  `new Promise((resolve, reject) => {
    const open = indexedDB.open("gutentype-daily");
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

export const typed = (days: readonly Day[]) =>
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

/** The account the page was loaded for, as the page's own requests name it. */
export const named = `headers: { "${accountHeader}": __PAGE_DATA__.user?.id ?? "" }`;
export const kept = `fetch("/_/gutentype/days", { ${named} }).then((r) => r.json()).then(({ days }) => days.length)`;
const verses = `fetch("/_/gutentype/read?pack=bsb", { ${named} }).then((r) => r.json()).then(({ rows }) => rows.length)`;
const sentence = `document.querySelector('[data-gt="days-sentence"]')`;

export async function signIn(visit: Visit, token: string): Promise<void> {
  await visit.goTo(`/login/${token}`);
  const left = `location.pathname.startsWith("/login/") === false && document.readyState === "complete"`;
  await visit.pressButton("Sign in");
  await visit.page.until(left).catch(() => {
    throw new Error("Not so: the link signs in");
  });
}

export const deleteAccount = `fetch("/_/account", { method: "DELETE", ${named} }).then((r) => r.status)`;

/** Every flow signs in with one address, and an earlier one leaves finished books in its account: start without. */
export async function removeOldAccount(
  visit: Visit,
  token: string = visit.token!,
): Promise<void> {
  const { width } = visit;
  const page = await openPage(visit.page.connection, { width, height: 900 });
  try {
    const old = new Visit(page, visit.origin, width, token);
    await signIn(old, token);
    await page.evaluate(deleteAccount);
  } finally {
    await page.close();
  }
}

/** The calendar and the three numbers on Profile, the same in both browsers (ISC-112). */
async function sameOnProfile(
  [first, second]: readonly [Visit, Visit],
  before: Day,
  long: Day,
  out: string,
): Promise<void> {
  // Until the second day after the launch, yesterday is no day the account can hold, and only the first browser has it.
  const early = before.date < launch;
  await first.goTo("/robots.txt");
  if (early) {
    await first.page.evaluate(
      inDatabase("readwrite", `(store) => void store.delete("${before.date}")`),
    );
  }
  const seen: StreakStanding[] = [];
  for (const visit of [first, second]) {
    await visit.goTo("/profile");
    seen.push(await visit.page.until<StreakStanding>(streakStanding));
  }
  same("Profile is the same in both browsers", seen[1], seen[0]);
  same(
    "the larger minutes are in both calendars",
    seen[0].days.at(-1),
    `${long.date} met ${Math.floor(long.minutes)}`,
  );
  const met = early ? 1 : 2;
  const days = met === 1 ? "1 day" : "2 days";
  same("the numbers", seen[0].numbers, [days, days, `${met} in total`]);
  for (const [i, { page, width }] of [first, second].entries()) {
    await writeFile(
      join(out, `challenge-sync-profile-${i + 1}-${width}.png`),
      await page.screenshot({ full: true }),
    );
  }
  await first.goTo("/robots.txt");
  if (early) await first.page.evaluate(typed([before]));
  await first.goTo("/account");
}

async function run(visit: Visit, out: string): Promise<() => Promise<void>> {
  const { page, width } = visit;
  await removeOldAccount(visit);
  await page.call("Emulation.setTimezoneOverride", { timezoneId });
  await visit.goTo("/robots.txt");
  const before = day(1, 25);
  const [short, long, longer] = [day(0, 12), day(0, 22.5), day(0, 26)];
  await page.evaluate(typed([before, short]));
  await signIn(visit, await visit.newToken!());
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
  // Yesterday stays in its browser until the second day after the launch.
  const sent = [before, short].filter(({ date }) => date >= launch);
  await visit.check(
    "the days are kept",
    `${kept}.then((n) => n === ${sent.length})`,
  );
  await visit.check("the sentence is gone", `${sentence} == null`);

  await visit.goTo("/read/3-john/1");
  const keys = await visit.keys(); // Waits for the text, so the box is there too.
  await visit.startTyping();
  await visit.typeKeys(keys);
  await visit.check("the verse is kept", `${verses}.then((n) => n === 1)`);

  const other = new Visit(
    await openPage(page.connection, { width, height: 900 }),
    visit.origin,
    width,
    await visit.newToken!(),
  );
  let done = false;
  try {
    await other.page.call("Emulation.setTimezoneOverride", { timezoneId });
    await other.goTo("/robots.txt");
    await other.page.evaluate(typed([long]));
    await signIn(other, other.token!);
    await other.goTo("/account");
    await other.sees("Signed in as");
    const has = (...days: readonly Day[]) =>
      `${shown}.then((text) => text === ${JSON.stringify(JSON.stringify({ goal, days }))})`;
    const early = sent.filter((day) => day !== short);
    await other.check(
      "the second browser has the merged days and the goal",
      has(...early, long),
    );
    await other.check("it is not asked", `${sentence} == null`);
    await other.check("it has the verse", `${verses}.then((n) => n === 1)`);
    await visit.goTo("/account");
    await visit.check("the first browser has the same", has(before, long));
    await sameOnProfile([visit, other], before, long, out);

    await other.goTo("/account");
    await other.sees("reading progress and typing days");
    const network = (offline: boolean) =>
      other.page.call("Network.emulateNetworkConditions", {
        offline,
        latency: 0,
        downloadThroughput: -1,
        uploadThroughput: -1,
      });
    await other.page.call("Network.enable");
    await network(true);
    await other.page.evaluate(typed([longer]));
    await other.pressButton("Sign out");
    await other.sees(
      "Today's typing from this browser has not reached your account.",
    );
    await other.check("nothing is erased", has(...early, longer));
    await writeFile(
      join(out, `challenge-sync-unsent-${width}.png`),
      await other.page.screenshot({ full: true }),
    );
    await other.pressButton("Stay signed in");
    await network(false);
    await other.pressButton("Sign out");
    await other.sees("You do not need an account to type");
    await other.check(
      "signing out leaves no hidden copy of the account's days either",
      `${inDatabase(
        "readonly",
        `(store, settings) => {
          const owner = settings.get("owner"), saved = settings.get("savedAccount");
          return () => owner.result == null && saved.result == null;
        }`,
      )}`,
    );
    await other.check(
      "signing out leaves no day in that browser",
      `${shown}.then((text) => JSON.parse(text).days.length === 0)`,
    );
    // The first browser's page has stayed open.
    await page.evaluate(`window.dispatchEvent(new Event("focus"))`);
    await visit.check(
      "looked at again, the first browser has what the second sent before it signed out",
      has(before, longer),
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
}

/** One browser, two tabs: another person signs in in the second while the first still shows the one before. */
async function runTwoTabs(
  visit: Visit,
  out: string,
): Promise<() => Promise<void>> {
  const { page, width } = visit;
  const { connection, browserContextId } = page;
  const someoneElse = () => visit.newToken!("someone.else@example.com");
  await removeOldAccount(visit);
  await removeOldAccount(visit, await someoneElse()); // A run that failed leaves its day there.
  await page.call("Emulation.setTimezoneOverride", { timezoneId });
  await visit.goTo("/robots.txt");
  await page.evaluate(typed([day(0, 14)]));
  await signIn(visit, await visit.newToken!());
  await visit.goTo("/account");
  await visit.sees("on which days and for how many minutes you typed");

  const { targetId } = await connection.call("Target.createTarget", {
    url: "about:blank",
    browserContextId,
  });
  const { sessionId } = await connection.call("Target.attachToTarget", {
    targetId,
    flatten: true,
  });
  const tab = new Page(connection, sessionId, browserContextId);
  for (const domain of ["Page", "Runtime", "Network"]) {
    await tab.call(`${domain}.enable`);
  }
  await tab.call("Emulation.setTimezoneOverride", { timezoneId });
  await tab.resize({ width, height: 900 });
  const second = new Visit(tab, visit.origin, width, null);
  await second.goTo(`/login/${await someoneElse()}`);
  // As on a slow connection: the session is the second person's, and no script of their page has run yet.
  await tab.call("Network.setCacheDisabled", { cacheDisabled: true });
  await tab.call("Network.setBlockedURLs", { urls: ["*.js"] });
  await tab.evaluate(`document.querySelector("form button").click()`);
  await second.check(
    "the second person is signed in",
    `location.pathname === "/account" && document.readyState === "complete"`,
  );
  const owner = inDatabase(
    "readonly",
    `(store, settings) => { const owner = settings.get("owner"); return () => owner.result; }`,
  );
  await visit.check(
    "the browser's days are still the first person's",
    `${owner}.then((id) => id === __PAGE_DATA__.user.id)`,
  );

  await visit.pressButton("I agree");
  await visit.sees("This page is out of date");
  await second.check(
    "nothing is stored for the second person",
    `${kept}.then((n) => n === 0)`,
  );
  await writeFile(
    join(out, `account-two-tabs-moved-${width}.png`),
    await page.screenshot({ full: true }),
  );

  await tab.call("Network.setBlockedURLs", { urls: [] });
  await second.goTo("/account");
  await second.sees("Signed in as someone.else@example.com");
  await second.pressButton("I agree");
  await second.check("the sentence is gone", `${sentence} == null`);
  await second.check(
    "nor after that page has run and its person has agreed",
    `${kept}.then((n) => n === 0)`,
  );
  await visit.pressButton("Load the page again");
  await visit.sees("Signed in as someone.else@example.com");
  return async () => {
    const status = await page.evaluate(deleteAccount);
    if (status >= 300) throw new Error(`Not so: deleted (${status})`);
    await removeOldAccount(visit, await visit.newToken!());
  };
}

export const syncFlows: readonly Flow[] = [
  {
    id: "account-two-tabs",
    address: "/account",
    reach:
      "Sign in with a day typed and do not agree yet. In a second tab of the same browser follow another person's sign-in link, on a connection so slow that no script of that page has run.",
    can: "Press I agree in the first tab, read that the page is out of date, and load it again.",
    proof:
      "The first person's day is not stored for the second one, neither then nor after the second page has run and its person has agreed. The first tab says that the browser is no longer signed in as its person; loaded again, it shows the second one.",
    fresh: true,
    signsIn: true,
    run: runTwoTabs,
  },
  {
    id: "challenge-sync",
    address: "/account",
    reach:
      "Sign in on two browsers with one account that agreed to the sentence before it named days, with days typed on both.",
    can: "Read the sentence, agree, and find the same days and the same daily goal on the other browser.",
    proof:
      "No day leaves the browser before I agree is pressed. Then both browsers hold the same days, the larger minutes for a day they share, and the same goal and verse, and Profile shows the same calendar and the same three numbers in both; the second is not asked. With no connection, signing out of one says that today's typing has not reached the account and erases nothing; with one, it sends that first, leaves none of the days there, and the other page shows it without a reload. Deleting the account removes them from the server.",
    fresh: true,
    signsIn: true,
    run: async (visit, out) => {
      try {
        return await run(visit, out);
      } catch (err) {
        // An account left behind has its days already, and the next width would not be asked.
        await visit.page.evaluate(deleteAccount).catch(() => {});
        throw err;
      }
    },
  },
];
