import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import {
  drillPath,
  GutentypePaths,
  learnRowPath,
  learnRows,
  loadBook,
  Pack,
} from "@gutentype/content";
import {
  keysDbName,
  keysStoreName,
  makeTypist,
  verseNumbers,
  type Weakness,
} from "@gutentype/engine";
import {
  bestsTruth,
  bookCardAgrees,
  chapterResultLacks,
  chartLacks,
  chartReads,
  doingLacks,
  lacksNothing,
  moreMissesLacks,
  resultInView,
} from "./coach-checks.ts";
import { drillResult } from "./drill-result.ts";
import { type Flow, type Visit } from "./flows.ts";
import { pictures } from "./front-flows.ts";
import { capture, telling } from "./keys-sync-flows.ts";
import {
  coachBeginner,
  type CoachSeed,
  coachSeed,
  coachSeedExpression,
  drillsSeed,
  drillsSeedExpression,
  type ReadRow,
} from "./seed.ts";
import { wearSkin } from "./typing-line.ts";
import { checkReadLatency, currentText } from "./typing-speed.ts";

/*
 * F14 coach browser flows (ISC-182..211) and replacement flows for closed criteria whose old flows drove removed
 * Learn pages (ISC-154, ISC-160, ISC-163, ISC-169, ISC-175).
 */

/** Owned Read IndexedDB database introduced in stage 1a (ISC-205). */
export const readOwnedDbName = "gutentype-read-owned";
export const readOwnedStoreName = "rows";

const coachShell = `document.querySelector('[data-gt="learn-coach"]')`;
const coachNoteEl = `document.querySelector('[data-gt="coach-note"]')`;
const scoreEl = `document.querySelector('[data-gt="score"]')`;
const scorePageEl = `document.querySelector('[data-gt="learn-score"]')`;
const drillPageEl = `document.querySelector('[data-gt="learn-drill"]')`;

const oldLearnStrings = ["too early to say", "at 200 there is enough"] as const;

const modelSettingPattern =
  /\b(?:openai|anthropic|gemini|groq|xai|mistral|deepseek|openrouter|cohere|model|llm|ai|azure_openai)[_-]?(?:api[_-]?)?(?:key|token)\b/i;

const providerHostPattern =
  /api\.openai\.com|api\.anthropic\.com|generativelanguage\.googleapis\.com|api\.groq\.com|api\.x\.ai|api\.mistral\.ai|openrouter\.ai|api\.cohere\.com|api\.deepseek\.com/i;

/** Scolding, gamification, or sermon words forbidden on coach UI copy (ISC-115, ISC-116, ISC-209). */
const forbiddenUiPattern =
  /\b(?:badge|badges|xp|level\s+\d+|streak broken|shame|guilt|sermon|devotional|blessed)\b/i;

/** Checks UI copy (excluding scripture verse text) for forbidden sample, scolding, gamification, or sermon words. */
export function findForbiddenCopy(
  text: string,
  { checkSample = true }: { readonly checkSample?: boolean } = {},
): string[] {
  const hits: string[] = [];
  if (checkSample && /\bsample\b/i.test(text)) {
    hits.push("sample");
  }
  const match = forbiddenUiPattern.exec(text);
  if (match != null) {
    hits.push(match[0]);
  }
  return hits;
}

/** Browser expression that counts rows in an IndexedDB object store (0 if the database does not exist). */
export function idbCountExpression(dbName: string, storeName: string): string {
  return `(async () => {
    const dbs = await indexedDB.databases();
    if (!dbs.some(({ name }) => name === ${JSON.stringify(dbName)})) return 0;
    return await new Promise((resolve, reject) => {
      const req = indexedDB.open(${JSON.stringify(dbName)});
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(${JSON.stringify(storeName)})) {
          db.close();
          resolve(0);
          return;
        }
        const tx = db.transaction(${JSON.stringify(storeName)}, "readonly");
        const count = tx.objectStore(${JSON.stringify(storeName)}).count();
        count.onsuccess = () => { db.close(); resolve(count.result); };
        count.onerror = () => { db.close(); reject(count.error); };
      };
    });
  })()`;
}

/** Clears IndexedDB and Web Storage on the app origin between seeded scenarios. */
async function wipeBrowser(visit: Visit): Promise<void> {
  await visit.goTo("/robots.txt");
  await visit.page.evaluate(`(async () => {
    localStorage.clear();
    sessionStorage.clear();
    const dbs = await indexedDB.databases();
    await Promise.all(
      dbs.map(({ name }) => new Promise((resolve) => {
        if (!name) return resolve();
        const req = indexedDB.deleteDatabase(name);
        req.onsuccess = req.onerror = req.onblocked = () => resolve();
      })),
    );
  })()`);
}

export async function seedBrowser(
  visit: Visit,
  seed: CoachSeed,
): Promise<void> {
  await wipeBrowser(visit);
  await visit.page.evaluate(coachSeedExpression(seed));
}

/** Reads UI text excluding scripture verses so copy checks never trip on Bible words. */
async function uiText(visit: Visit): Promise<string> {
  return await visit.page.evaluate<string>(`(() => {
    const clone = document.body.cloneNode(true);
    for (const el of clone.querySelectorAll("[data-gt-verse], [data-gt='verse'], .rd-verses, script, style")) {
      el.remove();
    }
    return clone.innerText.replace(/\\s+/g, " ").trim();
  })()`);
}

async function assertNoOverflow(visit: Visit, label: string): Promise<void> {
  const overflow = await visit.page.evaluate<number>(
    `document.documentElement.scrollWidth - document.documentElement.clientWidth`,
  );
  if (overflow > 0) {
    throw new Error(
      `Not so: ${label} scrolls sideways by ${overflow}px at ${visit.width}px`,
    );
  }
}

/**
 * Contract check requested by 2b: a row summary has 2 grid columns at 390px and 3 at 1440px.
 */
export async function checkRowGridColumns(visit: Visit): Promise<void> {
  const cols = await visit.page.evaluate<number>(
    `getComputedStyle(document.querySelector('[data-row="work"] summary')).gridTemplateColumns.split(" ").length`,
  );
  const expected = visit.width <= 640 ? 2 : 3;
  if (cols !== expected) {
    throw new Error(
      `Not so: [data-row="work"] summary has ${cols} grid columns at ${visit.width}px, expected ${expected}`,
    );
  }
}

async function snap(visit: Visit, out: string, name: string): Promise<void> {
  await writeFile(
    join(out, `${name}-${visit.width}.png`),
    await visit.page.screenshot({ full: true }),
  );
}

/** Computes deterministic ground truth for a seeded typist for ISC-211's independent reader. */
export function readerTruth(count: number, seed: CoachSeed) {
  const last100 = seed.read.slice(-100);
  const meanWpm =
    last100.reduce((sum, r) => sum + r.speed / 5, 0) /
    Math.max(1, last100.length);
  const meanAcc =
    (last100.reduce((sum, r) => sum + r.accuracy, 0) /
      Math.max(1, last100.length)) *
    100;
  const approxScore = Math.round(10 * meanWpm * (meanAcc / 100) ** 3);
  const last = seed.read.at(-1);
  return {
    verses: count,
    withRecords: seed.records.length,
    meanWpm: Number(meanWpm.toFixed(1)),
    meanAcc: Number(meanAcc.toFixed(1)),
    approxScore,
    lastVerse: last ? `${last.book} ${last.chapter}:${last.verse}` : null,
    expectedVerdict: count === 1 ? "Started" : "Flat",
  };
}

/* ---------- ISC-182: nothing waits on a count of verses ---------- */

async function noWait(visit: Visit, out: string): Promise<void> {
  const now = Date.now();
  for (const count of [1, 12, 99, 530] as const) {
    const seed = await coachSeed(count, now);
    await seedBrowser(visit, seed);
    await visit.goTo(GutentypePaths.learn);
    await visit.check(
      `coach shell for ${count} verses`,
      `${coachShell} != null`,
    );
    await visit.check(
      `numeric score for ${count} verses`,
      `/\\d/.test(${scoreEl}?.dataset.score ?? "")`,
    );
    const body = await visit.page.evaluate<string>(
      `document.body.innerText.replace(/\\s+/g, " ")`,
    );
    const lower = body.toLowerCase();
    for (const old of oldLearnStrings) {
      if (lower.includes(old)) {
        throw new Error(
          `Not so: old Learn string "${old}" still shown (${count})`,
        );
      }
    }
    if (!/words a minute/i.test(body) || !/%/.test(body)) {
      throw new Error(`Not so: speed and accuracy shown for ${count} verses`);
    }
    const verseLabel = count === 1 ? "1 verse" : `${count} verses`;
    if (!lower.includes(verseLabel)) {
      throw new Error(
        `Not so: page says what it rests on ("${verseLabel}") for ${count} verses`,
      );
    }
    if (count === 1 && !/started|starting point/i.test(body)) {
      throw new Error(`Not so: 1-verse verdict says started`);
    }
    if (count > 1 && !/flat|better|slipping|faster|slower/i.test(body)) {
      throw new Error(`Not so: verdict stated in words for ${count} verses`);
    }
    await snap(visit, out, `coach-no-wait-${count}`);
  }
}

/* ---------- ISC-184 & ISC-160: Learn opens on the coach's note ---------- */

async function coachNote(visit: Visit, out: string): Promise<void> {
  const now = Date.now();
  await seedBrowser(visit, await coachSeed(530, now));
  await visit.goTo(GutentypePaths.learn);
  await visit.check("coach shell is drawn", `${coachShell} != null`);
  await visit.check("coach note is drawn", `${coachNoteEl} != null`);
  await visit.check(
    "score is numeric with link to /learn/score",
    `/\\d/.test(${scoreEl}?.dataset.score ?? "") && document.querySelector('a[href="${GutentypePaths.learnScore}"]') != null`,
  );
  await visit.check(
    "one main button starts the next chapter in Read",
    `(() => {
      const btns = [...document.querySelectorAll('[data-gt="learn-glance"] a.gt-btn--main')];
      return btns.length === 1 && (btns[0].getAttribute("href") ?? "").startsWith("/read");
    })()`,
  );
  await visit.check(
    "four rows appear closed in his exact order with summary answers",
    `(() => {
      const els = [...document.querySelectorAll('[data-gt="coach-rows"] details[data-row]')];
      const ids = els.map((e) => e.dataset.row);
      const wanted = ${JSON.stringify(learnRows)};
      if (ids.length !== wanted.length || ids.some((id, i) => id !== wanted[i])) return false;
      return els.every((e) => !e.open && (e.querySelector("summary span")?.textContent.trim().length ?? 0) > 0);
    })()`,
  );
  await checkRowGridColumns(visit);
  await assertNoOverflow(visit, "coach-note");
  const fits = await visit.page.evaluate<boolean>(`(() => {
    const note = ${coachNoteEl}?.getBoundingClientRect();
    const score = ${scoreEl}?.getBoundingClientRect();
    const firstRow = document.querySelector('[data-row="now"] summary')?.getBoundingClientRect();
    return note != null && score != null && firstRow != null &&
      note.top >= 0 && score.top >= 0 && firstRow.bottom <= window.innerHeight + 240;
  })()`);
  if (!fits) {
    throw new Error(
      `Not so: coach note, score and rows are visible at the top at ${visit.width}px`,
    );
  }
  await pictures(visit, out, "coach-note");
  // A phone's first screen holds the closed rows down to the last one's rule. The longest note is put in last, because
  // it writes over the page's own.
  if (visit.width < 640) {
    await visit.page.resize({ width: visit.width, height: 844 });
    await rowsInFirstScreen(visit, "with this note");
    await visit.page.evaluate(
      `${coachNoteEl}.textContent = ${JSON.stringify(longestNote)}`,
    );
    await rowsInFirstScreen(visit, "with the longest note");
  }
}

/** The most the coach's note can come to, with dates, both levers and a goal not met yet. */
const longestNote =
  "You type 100.3 words a minute with 97.5% of keys right, from your latest 100 verses. That is slipping since Dec 28, 2025. The last day you typed, Dec 29, 2026, was faster than usual, with the usual misses. This week, do one thing: finish one chapter at 97 words a minute or faster. This week’s one chapter has not made it yet.";

async function rowsInFirstScreen(visit: Visit, when: string): Promise<void> {
  const [bottom, height] = await visit.page.evaluate<[number, number]>(
    `[document.querySelector('[data-gt="coach-rows"]').getBoundingClientRect().bottom + scrollY, innerHeight]`,
  );
  if (bottom > height) {
    throw new Error(
      `Not so: the four closed rows end inside the first screen ${when} (at ${bottom.toFixed(1)} of ${height})`,
    );
  }
}

/* ---------- ISC-185: How you're doing ---------- */

/** The flat typist, with the last day typed at another speed and with other misses. */
export async function changedToday(
  now: number,
  today: { readonly wpm: number; readonly missRate: number },
): Promise<CoachSeed> {
  const flat = await coachSeed(530, now);
  const other = await coachSeed(530, now, today);
  const day = 30; // Verses a day, as the seed has them.
  return {
    read: [...flat.read.slice(0, -day), ...other.read.slice(-day)],
    records: [...flat.records.slice(0, -day), ...other.records.slice(-day)],
    lessons: flat.lessons,
  };
}

async function coachDoing(visit: Visit, out: string): Promise<void> {
  const now = Date.now();
  const verses = { day: 30, week: 210 };
  const same = { speed: /same/i, accuracy: /same/i };
  // Three typists, for each word a number can have. Two of them have one number up and one down, so two shapes.
  for (const [typist, seed, words] of [
    [
      "faster today, with more misses",
      await changedToday(now, { wpm: 125, missRate: 0.07 }),
      { day: { speed: /faster/i, accuracy: /more misses/i } },
    ],
    ["the same today", await coachSeed(530, now), { day: same, week: same }],
    [
      "slower today, with fewer misses",
      await changedToday(now, { wpm: 60, missRate: 0.004 }),
      { day: { speed: /slower/i, accuracy: /fewer misses/i } },
    ],
  ] as const) {
    await seedBrowser(visit, seed);
    await visit.goTo(learnRowPath("now"));
    await lacksNothing(
      visit,
      `today and the last 7 days beside his usual, for a typist ${typist}`,
      doingLacks(verses, words),
    );
    await assertNoOverflow(visit, "coach-doing");
  }
  await pictures(visit, out, "coach-doing");
}

/* ---------- ISC-186: How you're improving (chart + bests) ---------- */

async function coachChart(visit: Visit, out: string): Promise<void> {
  const now = Date.now();
  const seed = await coachSeed(530, now);
  await seedBrowser(visit, seed);
  await visit.goTo(learnRowPath("chart"));
  await lacksNothing(
    visit,
    "the chart has every verse, both lines and the five bests",
    chartLacks(530, bestsTruth(seed.read, now)),
  );
  // The arrow keys move the reading line, and the line under the chart says the verse it is at.
  await visit.page.evaluate(
    `document.querySelector('[data-gt="history-chart"]').focus()`,
  );
  const last = seed.read.length - 1;
  let at = last;
  for (const [key, by] of [
    ["ArrowLeft", -1],
    ["ArrowLeft", -1],
    ["ArrowLeft", -1],
    ["ArrowRight", 1],
  ] as const) {
    await visit.page.pressNamed(key);
    at += by;
    await visit.check(
      `${key} reads out verse ${at + 1} of ${last + 1}`,
      chartReads(seed.read[at], now, at / last),
    );
  }
  await assertNoOverflow(visit, "coach-chart");
  await pictures(visit, out, "coach-chart");
}

/* ---------- ISC-187: Every chapter in numbers ---------- */

async function coachChapters(visit: Visit, out: string): Promise<void> {
  const now = Date.now();
  await seedBrowser(visit, await coachSeed(530, now));
  await visit.goTo(learnRowPath("chart"));
  await visit.check(
    "How you're improving row is open",
    `document.querySelector('details[data-row="chart"]')?.open === true`,
  );
  await visit.page.evaluate(`(() => {
    const inner = document.querySelector('details[data-row="chart"] details');
    if (inner && !inner.open) inner.querySelector("summary")?.click();
  })()`);
  await visit.check(
    "finished chapters table lists Acts 13 newest first with speed and accuracy",
    `(() => {
      const rows = [...document.querySelectorAll('details[data-row="chart"] details tbody tr')];
      if (rows.length < 2) return false;
      const first = rows[0].innerText.replace(/\\s+/g, " ");
      return /acts 13/i.test(first) && /\\d+\\.\\d/.test(first) && /%/.test(first);
    })()`,
  );
  await assertNoOverflow(visit, "coach-chapters");
  await snap(visit, out, "coach-chapters");
}

/* ---------- ISC-189 & ISC-154: What to work on ---------- */

const plantedSpot: readonly Weakness[] = [
  { spot: { level: "word", value: "the" }, slowdown: 2.2, missRate: 0.25 },
];

async function coachWork(visit: Visit, out: string): Promise<void> {
  const now = Date.now();
  // 1. With a planted weak spot: cost, was/now, reason (ISC-154), and drill button.
  await seedBrowser(
    visit,
    await coachSeed(530, now, { weaknesses: plantedSpot }),
  );
  await visit.goTo(learnRowPath("work"));
  await visit.check(
    "What to work on row is open",
    `document.querySelector('details[data-row="work"]')?.open === true`,
  );
  await visit.check(
    "listed items show cost, reason and drill link (at most 5)",
    `(() => {
      const row = document.querySelector('details[data-row="work"]');
      if (!row) return false;
      const items = [...row.querySelectorAll("ol > li")];
      if (items.length === 0 || items.length > 5) return false;
      return items.every((li) => {
        const text = li.innerText.replace(/\\s+/g, " ");
        const link = li.querySelector('a[href^="${GutentypePaths.learnDrill}?"]');
        return link != null && /(?:second|miss)/i.test(text);
      });
    })()`,
  );
  await assertNoOverflow(visit, "coach-work-spots");
  await snap(visit, out, "coach-work-spots");

  // 2. With flat typing (nothing worse): says so in one line and still offers a chapter drill.
  await seedBrowser(visit, await coachSeed(530, now, { missRate: 0.01 }));
  await visit.goTo(learnRowPath("work"));
  await visit.check(
    "nothing-worse line still offers a drill",
    `(() => {
      const row = document.querySelector('details[data-row="work"]');
      if (!row) return false;
      return row.querySelector('a[href^="${GutentypePaths.learnDrill}?"]') != null;
    })()`,
  );
  await snap(visit, out, "coach-work-none");
}

/* ---------- ISC-191: early typists (1 and 12 verses) ---------- */

async function coachEarly(visit: Visit, out: string): Promise<void> {
  const now = Date.now();
  for (const count of [1, 12] as const) {
    await seedBrowser(visit, await coachSeed(count, now, { missRate: 0.08 }));
    await visit.goTo(learnRowPath("work"));
    await visit.check(
      `What to work on answers for ${count} verses with a clean drill and no spot`,
      `(() => {
        const row = document.querySelector('details[data-row="work"]');
        if (!row || !row.open) return false;
        const text = row.innerText.replace(/\\s+/g, " ");
        const cleanLink = row.querySelector('a[href^="${GutentypePaths.learnDrill}?"][href*="clean"]');
        const namesSpot = /slower than your own/i.test(text);
        return /acts 13:\\d+/i.test(text) && cleanLink != null && !namesSpot;
      })()`,
    );
    await snap(visit, out, `coach-early-${count}`);
  }
}

/* ---------- ISC-192: no made-up numbers / zero "sample" ---------- */

async function coachNoRecords(visit: Visit, out: string): Promise<void> {
  const now = Date.now();
  await seedBrowser(visit, await coachSeed(530, now, { withRecords: 0 }));
  for (const path of [
    GutentypePaths.learn,
    learnRowPath("work"),
    learnRowPath("ways"),
    GutentypePaths.learnScore,
    "/read/acts/13",
  ]) {
    await visit.goTo(path);
    const text = await uiText(visit);
    if (/\bsample\b/i.test(text)) {
      throw new Error(`Not so: "${path}" contains the word "sample"`);
    }
  }
  await visit.goTo(learnRowPath("work"));
  await visit.check(
    "with no records, What to work on shows one line and no fabricated spot items",
    `(() => {
      const row = document.querySelector('details[data-row="work"]');
      if (!row || !row.open) return false;
      const text = row.innerText.replace(/\\s+/g, " ");
      return /keystroke|record/i.test(text) && !/\\bsample\\b/i.test(text);
    })()`,
  );
  await snap(visit, out, "coach-no-records");
}

/* ---------- ISC-193: chapter result on finishing last verse ---------- */

async function chapterResult(visit: Visit, out: string): Promise<void> {
  const now = Date.now();
  const full = await coachSeed(530, now);
  // Leave out the last verse of Acts 13 (verse 52) so typing it finishes the chapter.
  const almost: CoachSeed = {
    read: full.read.slice(0, -1),
    records: full.records.slice(0, -1),
    lessons: full.lessons,
  };
  await seedBrowser(visit, almost);
  await visit.goTo("/read/acts/13");
  await visit.check(
    "verse 52 is active",
    `document.querySelector("[data-gt-active-verse]")?.dataset.gtActiveVerse === "52"`,
  );
  const keys = await visit.keys();
  await visit.startTyping();
  // No faster than hands can: the history leaves such a verse out, and the result would be of 51 verses.
  await visit.typeKeys(keys, 90);
  await lacksNothing(
    visit,
    "Acts 13's result has every part above the verses",
    chapterResultLacks("Acts 13", 52, GutentypePaths.learnScore),
  );
  await visit.check(
    "a button goes on to the next chapter",
    `document.querySelector('[data-gt="chapter-result"] [data-gt="continue"]')?.getAttribute("href")?.startsWith("/read/acts/14")`,
  );
  await visit.check("the window shows the result", resultInView);
  await assertNoOverflow(visit, "chapter-result");
  await pictures(visit, out, "chapter-result");

  // Also check the last chapter of a 1-chapter book (3 John): keeps the book's finished card.
  const { chapters } = await loadBook(Pack.BSB, "3-john");
  // With more misses than usual, so that the sentences about misses have a difference to say.
  const typist = makeTypist({ seed: 193, wpm: 72, missRate: 0.1 });
  const threeJohn = chapters[0]
    .map((text, idx) => ({ verse: idx + 1, text }))
    .filter(({ text }) => text !== "");
  const records = threeJohn
    .slice(0, -1)
    .map(({ verse, text }, i) =>
      typist.verse(
        { pack: "bsb", book: "3-john", chapter: 1, verse },
        text,
        now - (20 - i) * 60_000,
      ),
    );
  const read: ReadRow[] = records.map((r) => {
    const { speed, accuracy } = verseNumbers(r);
    return {
      pack: r.pack,
      book: r.book,
      chapter: r.chapter,
      verse: r.verse,
      speed,
      accuracy,
      ts: r.finishedAt,
    };
  });
  // After a day of other verses, so that there is a usual to compare the book with.
  const earlier = await coachSeed(530, now - 86_400_000);
  await seedBrowser(visit, {
    read: [...earlier.read, ...read],
    records: [...earlier.records, ...records],
    lessons: full.lessons,
  });
  await visit.goTo("/read/3-john/1");
  const lastKeys = await visit.keys();
  await visit.startTyping();
  await visit.typeKeys(lastKeys, 90);
  await lacksNothing(
    visit,
    "3 John's result has every part above the verses",
    chapterResultLacks("3 John 1", threeJohn.length, GutentypePaths.learnScore),
  );
  await lacksNothing(
    visit,
    "3 John's result says its misses for the length of its verses",
    moreMissesLacks,
  );
  await visit.sees("Download the card");
  await visit.check("the book's card has the same speed", bookCardAgrees);
  await snap(visit, out, "chapter-result-book");
}

/* ---------- ISC-194: finished chapter shows its result again ---------- */

async function chapterResultAgain(visit: Visit, out: string): Promise<void> {
  const now = Date.now();
  await seedBrowser(visit, await coachSeed(530, now));
  await visit.goTo("/read/acts/13");
  await visit.sees("Acts 13 is done.");
  const readResult = `(() => {
    const heading = [...document.querySelectorAll("h2, h3")].find((e) => /acts 13 is done\\./i.test(e.textContent));
    return heading?.closest("section")?.innerText.replace(/\\s+/g, " ").trim() ?? "";
  })()`;
  const first = await visit.page.evaluate<string>(readResult);
  if (first === "") {
    throw new Error("Not so: chapter result section found on first visit");
  }
  await visit.goTo("/read/acts/13");
  await visit.sees("Acts 13 is done.");
  const reloaded = await visit.page.evaluate<string>(readResult);
  await visit.goTo(GutentypePaths.learn);
  await visit.goTo("/read/acts/13");
  await visit.sees("Acts 13 is done.");
  const secondVisit = await visit.page.evaluate<string>(readResult);
  if (reloaded !== first || secondVisit !== first) {
    throw new Error(
      "Not so: finished chapter result is identical after reload and second visit",
    );
  }
  await snap(visit, out, "chapter-result-again");
}

/* ---------- ISC-203: chosen mark stays in view while a chapter is typed ---------- */

async function readMark(visit: Visit, out: string): Promise<void> {
  const now = Date.now();
  await seedBrowser(visit, await coachSeed(530, now));
  await visit.goTo(learnRowPath("ways"));
  await visit.check(
    "Ways to improve row is open with accuracy and speed choices",
    `(() => {
      const row = document.querySelector('details[data-row="ways"]');
      if (!row?.open) return false;
      const text = row.innerText;
      return /for accuracy/i.test(text) && /for speed/i.test(text);
    })()`,
  );
  await visit.followLink("Type for accuracy");
  await visit.check(
    "Read opens with the chosen mark, switch, and no timer",
    `(() => {
      const text = document.body.innerText.replace(/\\s+/g, " ");
      const buttons = [...document.querySelectorAll("button")].map((b) => b.textContent.trim());
      return location.pathname.startsWith("/read/") &&
        /for accuracy/i.test(text) &&
        buttons.includes("Accuracy") &&
        buttons.includes("Speed") &&
        /no timer/i.test(text);
    })()`,
  );
  const keys = await visit.keys();
  await visit.startTyping();
  await visit.typeKeys(keys);
  await visit.check(
    "finished verse shows met or not-met with a word and a shape",
    `(() => {
      const done = document.querySelector('[data-gt-state="typed"]');
      return done != null && done.querySelector(".gt-sym, [data-sym]") != null;
    })()`,
  );
  await visit.pressButton("Speed");
  await visit.sees("For speed");
  await visit.goTo(await visit.page.evaluate<string>(`location.pathname`));
  await visit.sees("For speed");
  await assertNoOverflow(visit, "read-mark");
  await pictures(visit, out, "read-mark");
}

/* ---------- ISC-207: 31,102 verses open within 2 seconds + Read latency ---------- */

async function coachSpeed(visit: Visit, out: string): Promise<void> {
  const now = Date.now();
  const seed = await coachSeed(31_102, now);
  await seedBrowser(visit, seed);
  await visit.page.evaluate(
    drillsSeedExpression(await drillsSeed(seed.read, 20)),
  );

  const t0 = performance.now();
  await visit.page.goTo(visit.url(GutentypePaths.learn));
  await visit.check(
    "Learn usable for 31,102 verses and 20 drills",
    `/\\d/.test(${scoreEl}?.dataset.score ?? "") && /words a minute/i.test(${coachNoteEl}?.textContent) && !/reading your verses/i.test(${coachShell}?.textContent)`,
  );
  const learnMs = Math.round(performance.now() - t0);
  console.log(
    `Learn at ${visit.width}, 31,102 verses and 20 drills: ${learnMs} ms (limit 2000 ms)`,
  );
  if (learnMs > 2000) {
    throw new Error(
      `Not so: Learn took ${learnMs}ms for 31,102 verses at ${visit.width}px (limit 2000ms)`,
    );
  }

  // A closed row is not on the page, so what was drilled is worked out when its row is opened, or named by the address.
  const drilled = `document.querySelectorAll('[data-gt="drilled-item"]').length === 100`;
  const opened = performance.now();
  await visit.page.click(`document.querySelector('[data-row="ways"] summary')`);
  await visit.check("the row lists what was drilled", drilled);
  const rowMs = Math.round(performance.now() - opened);
  await visit.goTo("/robots.txt"); // The address differs in its fragment alone, which would load nothing.
  const named = performance.now();
  await visit.page.goTo(visit.url(learnRowPath("ways")));
  await visit.check("Learn opens at that row", drilled);
  const namedMs = Math.round(performance.now() - named);
  console.log(
    `Ways to improve at ${visit.width}, 20 drills: ${rowMs} ms to open (limit 2000 ms); Learn loaded with it open ${namedMs} ms (no limit)`,
  );
  if (rowMs > 2000) {
    throw new Error(
      `Not so: Ways to improve took ${rowMs}ms to open at ${visit.width}px (limit 2000ms)`,
    );
  }

  const t1 = performance.now();
  await visit.page.goTo(visit.url(GutentypePaths.learnScore));
  await visit.check(
    "Score page usable for 31,102 verses",
    `/\\d/.test(${scoreEl}?.dataset.score ?? "") && /\\d/.test(${scorePageEl}?.textContent) && !/reading your verses/i.test(${scorePageEl}.textContent)`,
  );
  const scoreMs = Math.round(performance.now() - t1);
  console.log(
    `Score page at ${visit.width}, 31,102 verses: ${scoreMs} ms (limit 2000 ms)`,
  );
  if (scoreMs > 2000) {
    throw new Error(
      `Not so: Score page took ${scoreMs}ms for 31,102 verses at ${visit.width}px (limit 2000ms)`,
    );
  }

  await snap(visit, out, "coach-speed");
  // The measure brings a history of its own, the same in both builds.
  await wipeBrowser(visit);
  await checkReadLatency(
    visit.page,
    visit.origin,
    process.env.GUTENTYPE_TYPING_BASELINE ??
      join(out, "typing-speed-before.json"),
    { withMark: true },
  );
}

/* ---------- ISC-209: Night & Kraft, no sideways scroll, word+shape, copy checks ---------- */

async function coachLook(visit: Visit, out: string): Promise<void> {
  const now = Date.now();
  await seedBrowser(visit, await coachSeed(530, now));
  const routes = [
    ["learn", GutentypePaths.learn],
    ["learn-now", learnRowPath("now")],
    ["learn-chart", learnRowPath("chart")],
    ["learn-work", learnRowPath("work")],
    ["learn-ways", learnRowPath("ways")],
    ["score", GutentypePaths.learnScore],
    ["drill", drillPath({ kind: "clean" })],
    ["chapter", "/read/acts/13"],
  ] as const;

  for (const [name, path] of routes) {
    await visit.goTo(path);
    const copy = await uiText(visit);
    const bad = findForbiddenCopy(copy);
    if (bad.length > 0) {
      throw new Error(
        `Not so: ${path} contains forbidden copy: ${bad.join(", ")}`,
      );
    }
    for (const skin of ["kraft", "night"] as const) {
      await wearSkin(visit, skin);
      await delay(200);
      await assertNoOverflow(visit, `${name} (${skin})`);
    }
    const bareSymbols = await visit.page.evaluate<number>(`(() => {
      return [...document.querySelectorAll(".gt-sym, [data-sym]")].filter((sym) => {
        const parentText = sym.parentElement?.innerText.replace(/\\s+/g, " ").trim() ?? "";
        return parentText === "" && !sym.closest("[aria-label]");
      }).length;
    })()`);
    if (bareSymbols > 0) {
      throw new Error(
        `Not so: ${path} has ${bareSymbols} symbols without words`,
      );
    }
  }
  await visit.goTo(GutentypePaths.learn);
  await pictures(visit, out, "coach-look");
}

/* ---------- ISC-211: captures for the independent reader ---------- */

async function coachReader(visit: Visit, out: string): Promise<void> {
  const now = Date.now();
  const truth: Record<
    string,
    ReturnType<typeof readerTruth> & { passedDrill?: boolean }
  > = {};

  for (const count of [1, 12, 87, 530] as const) {
    const seed = await coachSeed(count, now, { missRate: 0.04 });
    await seedBrowser(visit, seed);
    let passedDrill = false;

    if (count === 530) {
      await visit.goTo(drillPath({ kind: "clean" }));
      if (
        await visit.page.evaluate<boolean>(
          `${drillPageEl} != null && ${currentText} != null`,
        )
      ) {
        const keys = await visit.keys();
        await visit.startTyping();
        await visit.typeKeys(keys);
        await visit.sees("Passed.");
        passedDrill = true;
      }
    }

    truth[String(count)] = {
      ...readerTruth(count, seed),
      ...(count === 530 ? { passedDrill } : {}),
    };

    await visit.goTo(GutentypePaths.learn);
    await snap(visit, out, `coach-reader-${count}-learn`);
    for (const row of learnRows) {
      await visit.goTo(learnRowPath(row));
      await snap(visit, out, `coach-reader-${count}-learn-${row}`);
    }
    await visit.goTo(GutentypePaths.learnScore);
    await snap(visit, out, `coach-reader-${count}-score`);
    await visit.goTo("/read/acts/13");
    await snap(visit, out, `coach-reader-${count}-chapter`);
  }

  await writeFile(
    join(out, `coach-reader-truth-${visit.width}.json`),
    JSON.stringify(truth, null, 2) + "\n",
  );
}

/* ---------- ISC-208 / ISC-163 replacement: signed-out silence across coach screens ---------- */

async function coachSignedOut(visit: Visit, out: string): Promise<void> {
  const now = Date.now();
  await seedBrowser(visit, await coachSeed(530, now));
  const readBefore = await visit.page.evaluate<number>(
    idbCountExpression(readOwnedDbName, readOwnedStoreName),
  );
  const { sent, sockets, stop } = await capture(visit);
  try {
    for (const path of [
      GutentypePaths.learn,
      GutentypePaths.learnScore,
      "/read/acts/13",
      drillPath({ kind: "clean" }),
    ]) {
      await visit.goTo(path);
    }
    await visit.page.evaluate(`window.dispatchEvent(new Event("pagehide"))`);
    await delay(400);
  } finally {
    stop();
  }
  const { origin } = new URL(visit.origin);
  const wrong = [...sent.values()].flatMap((request) => {
    const why = telling(request, origin);
    return why == null ? [] : [`${request.method} ${request.url} ${why}`];
  });
  if (wrong.length > 0 || sockets.length > 0) {
    throw new Error(`Not so: ${[...wrong, ...sockets].join("; ")}`);
  }
  const readAfter = await visit.page.evaluate<number>(
    idbCountExpression(readOwnedDbName, readOwnedStoreName),
  );
  if (readAfter !== readBefore) {
    throw new Error(
      `Not so: signed-out coach visits changed Read rows (${readBefore} -> ${readAfter})`,
    );
  }
  await snap(visit, out, "coach-signed-out");
}

/* ---------- ISC-208 / ISC-169 replacement: no AI model call or setting ---------- */

async function coachNoModel(visit: Visit, out: string): Promise<void> {
  for (const pkg of ["keybr-config", "server", "gutentype-server"]) {
    const dir = join(import.meta.dirname, "../..", pkg, "lib");
    for (const name of await readdir(dir, { recursive: true })) {
      if (!/\.tsx?$/.test(name) || name.includes(".test.")) continue;
      const source = await readFile(join(dir, name), "utf8");
      const hit = modelSettingPattern.exec(source);
      if (hit != null) {
        throw new Error(
          `Not so: model setting "${hit[0]}" in ${pkg}/lib/${name}`,
        );
      }
    }
  }
  const now = Date.now();
  await seedBrowser(visit, await coachSeed(530, now));
  const { sent, sockets, stop } = await capture(visit);
  try {
    for (const path of [
      GutentypePaths.learn,
      learnRowPath("work"),
      learnRowPath("ways"),
      GutentypePaths.learnScore,
      drillPath({ kind: "clean" }),
      "/read/acts/13",
    ]) {
      await visit.goTo(path);
    }
  } finally {
    stop();
  }
  const { origin } = new URL(visit.origin);
  const external = [...sent.values()].filter(({ url }) => {
    if (url === "" || url.startsWith("data:") || url.startsWith("blob:")) {
      return false;
    }
    return new URL(url).origin !== origin || providerHostPattern.test(url);
  });
  if (external.length > 0 || sockets.length > 0) {
    throw new Error(
      `Not so: external or model requests (${external.map((r) => r.url).join(", ")})`,
    );
  }
  await snap(visit, out, "coach-no-model");
}

/* ---------- ISC-206 & ISC-175 companion: beginner path kept, old Learn gone ---------- */

async function coachParity(visit: Visit, out: string): Promise<void> {
  const now = Date.now();
  // 1. Beginner still gets Keybr's lessons on /learn, never the coach shell.
  await seedBrowser(visit, coachBeginner(now));
  await visit.goTo(GutentypePaths.learn);
  await visit.check(
    "beginner does not see coach shell",
    `${coachShell} == null`,
  );
  await visit.check("beginner has Keybr typing area", currentText);
  await snap(visit, out, "coach-parity-beginner");

  // 2. Past the letters: old Learn strings and ?lesson= route do not render old Learn.
  const seed = await coachSeed(87, now);
  await seedBrowser(visit, seed);
  await visit.goTo(`${GutentypePaths.learn}?lesson=1`);
  await visit.check("coach shell answers /learn", `${coachShell} != null`);
  await checkRowGridColumns(visit);
  const text = (
    await visit.page.evaluate<string>(`document.body.innerText`)
  ).toLowerCase();
  for (const old of oldLearnStrings) {
    if (text.includes(old)) {
      throw new Error(`Not so: old Learn string "${old}" still reachable`);
    }
  }
  const readCount = await visit.page.evaluate<number>(
    idbCountExpression(readOwnedDbName, readOwnedStoreName),
  );
  const keysCount = await visit.page.evaluate<number>(
    idbCountExpression(keysDbName, keysStoreName),
  );
  if (readCount !== seed.read.length || keysCount !== seed.records.length) {
    throw new Error(
      `Not so: history preserved (${readCount}/${seed.read.length} rows, ${keysCount}/${seed.records.length} records)`,
    );
  }
  await snap(visit, out, "coach-parity-coach");
}

export const coachFlows: readonly Flow[] = [
  {
    id: "coach-no-wait",
    address: "/learn",
    reach:
      "Seed typists of 1, 12, 99 and 530 verses past the letters and open Learn.",
    can: "Read speed, accuracy, score and a verdict from the first verse with what each rests on.",
    proof:
      "All four counts show speed, accuracy, score, verdict and verse count; neither old waiting string appears.",
    fresh: true,
    run: noWait,
  },
  {
    id: "coach-note",
    address: "/learn",
    reach: "Seed 530 verses past the letters and open Learn.",
    can: "Read the coach's note, score with Why it moved link, next-chapter button, and four closed rows.",
    proof:
      "The note, score, button and four closed rows in his order appear at the top; [data-row='work'] summary has 2 grid columns at 390 and 3 at 1440. At 390 by 844 the last closed row ends inside the first screen, also with the longest note there is.",
    fresh: true,
    run: coachNote,
  },
  {
    id: "coach-doing",
    address: "/learn#now",
    reach: "Open the How you're doing row on Learn with 530 seeded verses.",
    can: "Compare today and the last 7 days against usual speed, accuracy and missed keys in every 100.",
    proof:
      "Three columns with the number of verses behind each, and missed keys in every 100, today's and the usual, which point the way their word says. For typists who were faster with more misses, the same, and slower with fewer misses today, each comparison says so with a word and a shape together, and up and down have two shapes.",
    fresh: true,
    run: coachDoing,
  },
  {
    id: "coach-chart",
    address: "/learn#chart",
    reach: "Open the How you're improving row on Learn with 530 seeded verses.",
    can: "Read every verse plotted with 10- and 100-verse lines, move the reading line with arrow keys, and read five bests.",
    proof:
      "530 points in each plot, those under the scale said in words, two rolling lines named in words and drawn differently, and the five bests with the values and dates worked out from the seeded rows. Each arrow key moves the reading line to the next verse, and the line under the chart says its name, date and numbers.",
    fresh: true,
    run: coachChart,
  },
  {
    id: "coach-chapters",
    address: "/learn#chart",
    reach:
      "Open Every chapter in numbers inside How you're improving with 530 seeded verses.",
    can: "Read every finished chapter's speed, accuracy and numbers, newest first.",
    proof: "Table rows list finished chapters newest first with Acts 13 first.",
    fresh: true,
    run: coachChapters,
  },
  {
    id: "coach-work",
    address: "/learn#work",
    reach:
      "Open What to work on with a planted weak spot and with flat typing.",
    can: "See each spot's cost, was and now, reason, and drill button, or the nothing-worse line.",
    proof:
      "Planted spot lists cost and reason with a drill link (at most 5 items); flat typing still offers a drill.",
    fresh: true,
    run: coachWork,
  },
  {
    id: "coach-early",
    address: "/learn#work",
    reach: "Open What to work on as typists with 1 and 12 verses.",
    can: "See the verse with the most missed keys and start a clean drill on it.",
    proof:
      "Names the verse in Acts 13 and offers a clean drill without naming any letter, word or pattern spot.",
    fresh: true,
    run: coachEarly,
  },
  {
    id: "coach-no-records",
    address: "/learn#work",
    reach:
      "Seed 530 Read rows with zero keystroke records and visit Learn, Score and Acts 13.",
    can: "Read the honest one-line notice where records are needed without any fabricated numbers.",
    proof:
      "Zero occurrences of the word sample on any coach screen; What to work on shows one line and no made-up spot numbers.",
    fresh: true,
    run: coachNoRecords,
  },
  {
    id: "chapter-result",
    address: "/read/acts/13",
    reach: "Finish the last verse of Acts 13 (and 3 John 1) in Read.",
    can: "Read the chapter result above the verses, and the book card on the last chapter of a book.",
    proof:
      "The window shows the result, above the verses: the sentence, speed and keys right each with the usual, a word and a shape, a bar for each of the 52 verses with the usual speed across them and the most misses numbered, the score and why, each costly word in its phrase, and both buttons. The speed is the mean of the verses under it and the only one for the chapter. 3 John 1, typed with more misses than usual, has the same, says more misses for their length in both sentences, and has the book's card with the same speed.",
    fresh: true,
    run: chapterResult,
  },
  {
    id: "chapter-result-again",
    address: "/read/acts/13",
    reach: "Reopen finished Acts 13 after a reload and after visiting Learn.",
    can: "See the same chapter result worked out from history.",
    proof:
      "Result numbers are identical on first visit, after reload, and on second visit.",
    fresh: true,
    run: chapterResultAgain,
  },
  {
    id: "drill-result",
    address: "/learn/drill?kind=clean",
    reach:
      "Signed out, drill a clean verse, leave a drill of a chapter's words partway, and finish one. Then sign in, out, in as a second account, and as the first again, and delete that account.",
    can: "See each word's speed and misses before and in the drill, find the result again, and keep it from everybody else.",
    proof:
      "Each word has its numbers before and in the drill, with a word and a shape. The drill left partway says so and which word had passed. The result reads the same after a reload and for the account that signs in. It is gone after signing out and after the account is deleted, and a second account is not shown it while its rows are in the browser. The drills add no verse, no keystroke record and no lesson.",
    fresh: true,
    signsIn: true,
    run: drillResult,
  },
  {
    id: "read-mark",
    address: "/read/acts/14",
    reach:
      "Choose Type for accuracy on Learn, type a verse in Read, switch to Speed and reload.",
    can: "Keep the chosen mark in view with no timer, see met/not-met per verse, and remember the switch.",
    proof:
      "Mark and switch stay in view with no timer, finished verse shows word and shape, and Speed choice survives reload.",
    fresh: true,
    run: readMark,
  },
  {
    id: "coach-speed",
    address: "/learn",
    reach:
      "Set GUTENTYPE_TYPING_BASELINE to a report that typing-pairs.ts made on this machine (docs/TYPING-SPEED.md). Seed 31,102 verses (the whole Bible) and 20 finished drills, and open Learn, Score, and Read.",
    can: "Open Learn and Score within 2 seconds and type in Read, with a chosen mark in view, as fast as in the release before.",
    proof:
      "Learn and /learn/score each show their numbers within 2000 ms, Ways to improve opens with 20 drills listed within 2000 ms, and 200 keys in Read with the mark in view stay within 10% of the slowest baseline run at that width. The milliseconds of all three are printed.",
    fresh: true,
    run: coachSpeed,
  },
  {
    id: "coach-look",
    address: "/learn",
    reach:
      "Visit every coach screen and row in Night and Kraft at 1440 and 390.",
    can: "Read every status with a word and shape, with no sideways scroll and plain copy.",
    proof:
      "Zero horizontal overflow, zero bare symbols without text, and zero forbidden sample/scolding/sermon words.",
    fresh: true,
    run: coachLook,
  },
  {
    id: "coach-reader",
    address: "/learn",
    reach:
      "Capture Learn, Score and Acts 13 for four seeded typists (1, 12, 87, and 530 with a passed drill).",
    can: "Hand an independent reader the captures and ground-truth JSON to check all 12 answers.",
    proof:
      "Captures Learn (all rows), Score, and Acts 13 for 1, 12, 87 and 530 verses plus coach-reader-truth.json.",
    fresh: true,
    run: coachReader,
  },
  {
    id: "coach-signed-out",
    address: "/learn",
    reach: "Signed out, visit Learn, Score, Acts 13, and a drill.",
    can: "Use every coach screen without the browser sending anything about typing.",
    proof:
      "Zero telling requests or WebSockets captured, and zero Read rows written to gutentype-read-owned.",
    fresh: true,
    run: coachSignedOut,
  },
  {
    id: "coach-no-model",
    address: "/learn",
    reach:
      "Audit server config source and visit every coach screen while watching network requests.",
    can: "Run the coach and drills purely in the browser with no AI model.",
    proof:
      "Zero AI model key settings in server source and zero requests to any external or model host.",
    fresh: true,
    run: coachNoModel,
  },
  {
    id: "coach-parity",
    address: "/learn",
    reach:
      "Check a beginner on Learn, then a past-letters typist on /learn?lesson=1.",
    can: "Keep Keybr's beginner path intact while removing old Learn pages and preserving stored history.",
    proof:
      "Beginner gets Keybr lessons; past-letters gets CoachPage with 2/3 summary grid columns, no old waiting strings, and intact Read/keystroke stores.",
    fresh: true,
    run: coachParity,
  },
  {
    id: "engine-lesson-reason",
    address: "/learn#work",
    reach:
      "Open What to work on with a planted weak spot and with flat typing (ISC-154 replacement for removed 4-verse lesson).",
    can: "See each drill item\u2019s reason, cost, was and now, and start its drill.",
    proof:
      "Every listed weak spot states its cost and reason beside its drill button (at most 5 items); flat typing shows the nothing-worse line and still offers a drill.",
    fresh: true,
    run: coachWork,
  },
  {
    id: "engine-learn-glance",
    address: "/learn",
    reach:
      "Seed 530 verses past the letters and open Learn (ISC-160 replacement for removed answer page).",
    can: "Answer am I getting better on the first screen without scrolling.",
    proof:
      "The coach\u2019s note, score with Why it moved link, next-chapter button, and four closed rows appear at the top at 1440 and 390; summary grid has 2 columns at 390 and 3 at 1440.",
    fresh: true,
    run: coachNote,
  },
];
