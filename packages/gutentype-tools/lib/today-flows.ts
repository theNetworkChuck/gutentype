import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { type Page } from "./browser.ts";
import { inDatabase, removeOldAccount, signIn } from "./challenge-sync.ts";
import { type Flow, Visit } from "./flows.ts";
import { pictures } from "./front-flows.ts";

/*
 * The daily goal on the pages (ISC-103, 104, 106 and 111). Nobody waits for half an hour: the keys are real, and the
 * page is told that they are further apart than they were.
 */

const line = `document.querySelector('[data-gt="today"]')`;
const bar = `document.querySelector('[data-gt="goal-bar"]')`;
const box = `document.querySelector("textarea")`;
const isNow = `${line}?.dataset.now === "true"`;

/** Where it is noon now, so that no minute of a flow falls on the day before or after. */
function noonZone(at = new Date()): string {
  const ahead = 12 - at.getUTCHours();
  return ahead === 0
    ? "Etc/GMT"
    : `Etc/GMT${ahead > 0 ? "-" : "+"}${Math.abs(ahead)}`; // Its signs are the other way round.
}

/** Every key's own time comes from `gutentypeClock` once that is set. */
const clock = `(() => {
  const { get } = Object.getOwnPropertyDescriptor(Event.prototype, "timeStamp");
  Object.defineProperty(Event.prototype, "timeStamp", {
    configurable: true,
    get() { return globalThis.gutentypeClock ?? get.call(this); },
  });
})()`;

/** Noon, and a clock for the keys. Gives the zone, for the dates of days put in the browser. */
async function atNoon(page: Page): Promise<string> {
  const timezoneId = noonZone();
  await page.call("Emulation.setTimezoneOverride", { timezoneId });
  await page.call("Page.addScriptToEvaluateOnNewDocument", { source: clock });
  return timezoneId;
}

/** Presses the keys, each this long after the last as far as the page can tell. */
async function typeApart(
  page: Page,
  keys: readonly string[],
  gapMs: number,
): Promise<void> {
  for (const key of keys) {
    await page.evaluate(
      `globalThis.gutentypeClock = (globalThis.gutentypeClock ?? performance.now()) + ${gapMs}`,
    );
    await page.press(key);
    await delay(15);
  }
}

/** Yesterday's goal met and most of today's, as typing leaves them there. */
async function putDays(
  visit: Visit,
  timeZone: string,
  todayMinutes: number,
): Promise<void> {
  const row = (daysAgo: number, minutes: number) => ({
    date: new Date(Date.now() - daysAgo * 86_400_000).toLocaleDateString(
      "sv-SE", // Year, month and day, with dashes.
      { timeZone },
    ),
    minutes,
    goal: 30,
    met: minutes >= 30,
  });
  await visit.goTo("/robots.txt"); // The app's own origin, and nothing running.
  await visit.page.evaluate(
    inDatabase(
      "readwrite",
      `(store) => { for (const day of ${JSON.stringify([row(1, 31), row(0, todayMinutes)])}) store.put(day); }`,
    ),
  );
}

const barSays = `(() => {
  const { minutes, goal, met } = ${bar}.dataset;
  return JSON.stringify({ minutes, goal, met, words: ${bar}.textContent.trim() });
})()`;

const says = (words: string) =>
  `[...document.querySelectorAll('[data-gt="today"] :is(.gt-label, .gt-today__streak)')].map((e) => e.textContent.trim()).join(" ") === ${JSON.stringify(words)}`;

/** The notice is the line itself: as high as it was, under the text and off the caret. */
const leavesTextFree = (height: number) => `(() => {
  const notice = ${line}.getBoundingClientRect();
  const caret = document.querySelector('.gt-type [style*="--textinput-cursor"]').getBoundingClientRect();
  return Math.abs(notice.height - ${height}) <= 1 && caret.bottom <= notice.top;
})()`;

/** All of the line and the caret are on the screen, wherever the page is scrolled to. */
const onScreen = `[${line}, document.querySelector('.gt-type [style*="--textinput-cursor"]')].every((e) => {
  const { top, bottom } = e.getBoundingClientRect();
  return top >= 0 && bottom <= innerHeight;
})`;

const heightOf = `${line}.getBoundingClientRect().height`;

/** The goal has just been met by typing here: what the page says and does, then the same after a reload. */
async function checkNotice(
  visit: Visit,
  out: string,
  name: string,
  height: number,
  goOn: () => Promise<void>,
): Promise<void> {
  const { page } = visit;
  await visit.check("the page says so the moment the goal is met", isNow);
  await visit.check(
    "it says the streak is one day longer",
    says("Goal met: 30 minutes today Streak: 2 days"),
  );
  await visit.check(
    "a screen reader is told once",
    `document.querySelector('[data-gt="goal-met"][aria-live="polite"]').textContent === "Goal met. Streak: 2 days."`,
  );
  await visit.check(
    "the typing keeps the keys",
    `document.activeElement === ${box}`,
  );
  await visit.check("the line covers nothing", leavesTextFree(height));
  await visit.check("the line and the caret are on the screen", onScreen);
  await visit.check(
    "it is the only notice",
    `document.querySelectorAll('[data-now="true"], [class*="toast" i], [class*="alert" i]').length === 1`,
  );
  await goOn();
  await visit.check("it is still there while typing goes on", isNow);
  await pictures(visit, out, name);

  await page.reload();
  await visit.check(
    "after a reload the goal is met and nothing announces it",
    `${says("Goal met: 30 minutes today Streak: 2 days")} && !(${isNow})`,
  );
}

async function runLearn(visit: Visit, out: string): Promise<void> {
  const { page } = visit;
  await putDays(visit, await atNoon(page), 29.95);
  await visit.learn();
  await visit.check(
    "today so far",
    says("29 of 30 minutes today Streak: 1 day"),
  );
  const height = await page.evaluate<number>(heightOf);
  const keys = await visit.keys();
  await visit.startTyping();
  await typeApart(page, keys, 100);
  await checkNotice(visit, out, "goal-met-learn", height, async () => {
    await visit.check(
      "the next lesson is there",
      `document.querySelectorAll('span[style*="--textinput--hit"]').length === 0`,
    );
    await typeApart(page, (await visit.keys()).slice(0, 5), 100);
    await visit.checkLetters(5, 0);
  });
}

async function runRead(visit: Visit, out: string): Promise<void> {
  const { page } = visit;
  await putDays(visit, await atNoon(page), 29.95);
  await visit.goTo("/read/john/1");
  const keys = await visit.keys(); // Waits for the text.
  await visit.check(
    "today so far",
    says("29 of 30 minutes today Streak: 1 day"),
  );
  const height = await page.evaluate<number>(heightOf);
  await visit.startTyping();
  await typeApart(page, keys.slice(0, 5), 1000);
  await checkNotice(visit, out, "goal-met-read", height, async () => {
    await typeApart(page, keys.slice(5, 12), 100);
    await visit.checkLetters(12, 0);
  });

  await putDays(visit, await atNoon(page), 10);
  await visit.goTo("/read/john/1");
  await visit.keys();
  await visit.startTyping();
  await typeApart(page, keys.slice(0, 13), 10_000);
  await page.reload();
  await visit.check(
    "a reload right after the last key keeps all twelve gaps",
    `${bar}?.dataset.minutes === "12"`,
  );
}

async function runOneGoal(visit: Visit, out: string): Promise<void> {
  const { page, width } = visit;
  await atNoon(page);
  await visit.learn();
  const lesson = await visit.keys();
  await visit.startTyping();
  await typeApart(page, lesson, (10.02 * 60_000) / (lesson.length - 1));
  await visit.check(
    "a lesson of ten minutes counts",
    `${bar}?.dataset.minutes === "10"`,
  );

  await visit.goTo("/read/john/1");
  await visit.check(
    "Read shows Learn's minutes",
    `${bar}?.dataset.minutes === "10"`,
  );
  await visit.startTyping();
  // Between two keys ten seconds count, between two verses nothing.
  for (let gaps = 120; gaps > 0;) {
    const verse = await page.evaluate<string>(
      `document.querySelector("[data-gt-active-verse]").dataset.gtActiveVerse`,
    );
    const keys = (await visit.keys()).slice(0, gaps + 1);
    await typeApart(page, keys, 10_000);
    gaps -= keys.length - 1;
    if (gaps > 0) {
      await visit.check(
        "the next verse",
        `document.querySelector("[data-gt-active-verse]").dataset.gtActiveVerse !== "${verse}"`,
      );
    }
  }
  await visit.check("ten and twenty minutes meet the goal of thirty", isNow);
  const seen: string[] = [];
  for (const path of ["/read/john/1", "/learn", "/"]) {
    await visit.goTo(path);
    await visit.check(`${path} shows the goal`, `${bar} != null`);
    seen.push(await page.evaluate<string>(barSays));
  }
  const wanted = JSON.stringify({
    minutes: "30",
    goal: "30",
    met: "true",
    words: "Goal met: 30 minutes today",
  });
  if (seen.some((each) => each !== wanted)) {
    throw new Error(`Not so: every page says the same (${seen.join(" ")})`);
  }
  await visit.sees("1 day in a row");
  await writeFile(
    join(out, `one-goal-front-${width}.png`),
    await page.screenshot({ full: true }),
  );
  await pictures(visit, out, "one-goal-front");
}

/** What a signed-out browser knows of a person, as the front page shows it, and the rows themselves. */
const standing = `(async () => {
  const side = document.querySelector('[data-gt="today-side"]');
  const typed = document.querySelector('[data-gt="bible-counter"]')?.dataset.typed;
  if (side?.dataset.streak == null || typed == null) return null;
  const days = await ${inDatabase(
    "readonly",
    `(store) => { const days = store.getAll(); return () => days.result; }`,
  )};
  return JSON.stringify({ typed, side: side.innerText, streak: side.dataset.streak, days });
})()`;

async function runPersists(visit: Visit, out: string): Promise<void> {
  const { origin, width, launch } = visit;
  const profile = await mkdtemp(join(tmpdir(), "gutentype-kept-"));
  const inBrowser = async <T>(steps: (visit: Visit) => Promise<T>) => {
    const browser = await launch!(profile);
    try {
      const page = await browser.newPage({ width, height: 900 });
      return await steps(new Visit(page, origin, width, null));
    } finally {
      await browser.close();
    }
  };
  try {
    const before = await inBrowser(async (first) => {
      await putDays(first, await atNoon(first.page), 24);
      await first.goTo("/read/3-john/1");
      const keys = await first.keys();
      await first.startTyping();
      await typeApart(first.page, keys, 1000);
      await delay(1500); // The last second of typing is on its way to the database.
      await first.goTo("/");
      await first.check(
        "the verse is counted",
        `document.querySelector('[data-gt="bible-counter"]')?.dataset.typed === "1"`,
      );
      const known = await first.page.until<string>(standing);
      const { days, streak } = JSON.parse(known);
      if (streak !== "1" || days.length !== 2 || !(days[1].minutes > 24)) {
        throw new Error(`Not so: the typing is added to today (${known})`);
      }
      await first.page.reload();
      const again = await first.page.until<string>(standing);
      if (again !== known) {
        throw new Error(`Not so: a reload keeps it all (${known}; ${again})`);
      }
      return known;
    });
    await inBrowser(async (second) => {
      await atNoon(second.page);
      await second.goTo("/");
      const after = await second.page.until<string>(standing);
      await writeFile(
        join(out, `challenge-persists-restarted-${width}.png`),
        await second.page.screenshot({ full: true }),
      );
      if (after !== before) {
        throw new Error(`Not so: a restart keeps it all (${before}; ${after})`);
      }
    });
  } finally {
    await rm(profile, { recursive: true, force: true, maxRetries: 5 });
  }
}

const chapter = "/read/3-john/1";

/** A tab the browser opens again from its own copy: made for someone who has signed out since. */
async function runKeptPage(
  visit: Visit,
  out: string,
): Promise<() => Promise<void>> {
  const { page } = visit;
  const token = () => visit.newToken!("kept.page@example.com");
  const zone = await atNoon(page);
  await signIn(visit, await token());
  const copies = new Map<string, string>();
  for (const path of [chapter, "/learn"]) {
    copies.set(
      path,
      await page.evaluate(`fetch("${path}").then((r) => r.text())`),
    );
  }
  await visit.goTo("/account");
  await visit.pressButton("Sign out");
  await visit.sees("You do not need an account to type");

  await putDays(visit, zone, 12);
  const guests = says("12 of 30 minutes today Streak: 1 day");
  for (const [path, html] of copies) {
    await visit.goTo(path);
    await visit.check("the days are a guest's", guests);
    await page.call("Fetch.enable", {
      patterns: [{ urlPattern: `*${path}`, resourceType: "Document" }],
    });
    const stop = page.listen(({ method, params }) => {
      if (method === "Fetch.requestPaused") {
        void page.call("Fetch.fulfillRequest", {
          requestId: params.requestId,
          responseCode: 200,
          responseHeaders: [
            { name: "content-type", value: "text/html; charset=UTF-8" },
          ],
          body: Buffer.from(html).toString("base64"),
        });
      }
    });
    await page.reload();
    await visit.check("it is the old page", `__PAGE_DATA__.user != null`);
    await visit.sees("This page is out of date");
    await visit.check("it shows the guest's day", guests);
    await visit.check(
      "the days and the settings are still the guest's",
      `(async () => localStorage.getItem("settings") != null && await ${inDatabase(
        "readonly",
        `(store, settings) => {
          const days = store.count(), owner = settings.get("owner"), saved = settings.get("savedAccount");
          return () => days.result === 2 && owner.result == null && saved.result == null;
        }`,
      )})()`,
    );
    await pictures(visit, out, `kept-page${path.replaceAll("/", "-")}`);
    stop();
    await page.call("Fetch.disable");
    await visit.pressButton("Load the page again");
    await visit.check(
      "the new page is a guest's and says nothing of it",
      `globalThis.__PAGE_DATA__?.user === null && document.querySelector('[data-gt="days-moved"]') == null && ${guests}`,
    );
  }
  return async () => {
    await removeOldAccount(visit, await token());
  };
}

export const todayFlows: readonly Flow[] = [
  {
    id: "kept-page",
    address: chapter,
    reach:
      "Sign in, open a chapter or Learn, and sign out. Type signed out, then have the browser show the page from its own copy, made while you were signed in.",
    can: "Read under the text that the page is out of date, and load it again.",
    proof:
      "The days typed signed out stay as they are and are not taken for the account. The page shows them, says that it is out of date, and is a signed-out one when loaded again.",
    fresh: true,
    signsIn: true,
    run: runKeptPage,
  },
  {
    id: "goal-met-learn",
    address: "/learn",
    reach:
      "Signed out, with yesterday's goal met and a few seconds of today's 30 minutes left, type a lesson to its end.",
    can: "Read under the text that the goal is met and how long the streak is, and go straight on typing.",
    proof:
      "The line at the foot of the typing screen turns into a band with a mark, the words and the new streak. It is as high as before, covers no text and leaves the keys in the typing: the next lesson takes them without a click. After a reload it does not announce the goal again.",
    fresh: true,
    run: runLearn,
  },
  {
    id: "goal-met-read",
    address: "/read/john/1",
    reach:
      "Signed out, with yesterday's goal met and a few seconds of today's 30 minutes left, type into a verse.",
    can: "Read under the verse that the goal is met and how long the streak is, and go straight on typing.",
    proof:
      "As in Learn, in the middle of a verse: the letters go on from where they were.",
    fresh: true,
    run: runRead,
  },
  {
    id: "one-goal",
    address: "/",
    reach:
      "Signed out in a new browser, spend ten minutes on a lesson and twenty on verses.",
    can: "See the same goal, minutes and words on Learn, on a chapter and on the front page.",
    proof:
      "The goal of 30 minutes is met by the two together, and all three pages say so in the same words.",
    fresh: true,
    run: runOneGoal,
  },
  {
    id: "challenge-persists",
    address: "/",
    reach:
      "Signed out, type a verse. Then reload the page, and close the browser and open it again.",
    can: "Find the count of verses, the goal bar, the streak and the days as they were.",
    proof:
      "All of them are the same after the reload and in the browser started again on the same profile.",
    fresh: true,
    run: runPersists,
  },
];
