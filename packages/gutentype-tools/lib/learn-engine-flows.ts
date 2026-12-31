import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { loadBook, Pack } from "@gutentype/content";
import {
  compactVerse,
  keysDbName,
  keysStoreName,
  makeTypist,
  type TypedVerse,
  type Weakness,
} from "@gutentype/engine";
import { type Flow, type Visit } from "./flows.ts";
import { makeSeed, seedExpression } from "./seed.ts";

/* Learn's own history stays as it was when Learn hands over to the coach (ISC-175). */

const day = 86_400_000;
const one = (name: string) => `document.querySelector('[data-gt="${name}"]')`;
const coachPage = `${one("learn-coach")} != null`;

/** Slow for this person, and still over Learn's target speed: otherwise it is a letter to learn. */
const slow: readonly Weakness[] = [
  { spot: { level: "letter", value: "b" }, slowdown: 1.4, missRate: 0.25 },
  { spot: { level: "word", value: "him" }, slowdown: 2.2, missRate: 0.2 },
];
const gone: Weakness = {
  spot: { level: "word", value: "that" },
  slowdown: 2.4,
  missRate: 0.25,
};

/**
 * Six weeks of a made-up person's typing in Read: 45 words a minute at first with three weak spots, 54 in the last
 * weeks, when one of them is gone.
 */
async function sixWeeks(now: number): Promise<TypedVerse[]> {
  const { chapters } = await loadBook(Pack.BSB, "john");
  const verses = chapters.flatMap((texts, c) =>
    texts.flatMap((text, v) =>
      text === "" ? [] : [{ chapter: c + 1, verse: v + 1, text }],
    ),
  );
  const before = makeTypist({
    seed: 160,
    wpm: 45,
    missRate: 0.05,
    weaknesses: [...slow, gone],
  });
  const lately = makeTypist({
    seed: 161,
    wpm: 54,
    missRate: 0.03,
    weaknesses: slow,
  });
  const days = 42;
  const each = 20;
  return Array.from({ length: days * each }, (_, i) => {
    const { text, ...ref } = verses[i % verses.length];
    const on = Math.floor(i / each);
    return (on < 14 ? before : lately).verse(
      { pack: "bsb", book: "john", ...ref },
      text,
      now - (days - on) * day + (i % each) * 60_000,
    );
  });
}

/** Puts the record in this browser as Read leaves it there for a person who is not signed in. */
async function putRecord(
  visit: Visit,
  records: readonly TypedVerse[],
): Promise<void> {
  await visit.goTo("/learn"); // The app makes its own database.
  await visit.check(
    "the app made the record's database",
    `indexedDB.databases().then((all) => all.some(({ name }) => name === ${JSON.stringify(keysDbName)}))`,
  );
  await visit.goTo("/robots.txt"); // The app's own origin, and nothing running.
  const rows = records.map((row) => ({
    ...compactVerse(row),
    owner: 0,
    sent: false,
  }));
  await visit.page.evaluate(`new Promise((resolve, reject) => {
    const request = indexedDB.open(${JSON.stringify(keysDbName)});
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction(${JSON.stringify(keysStoreName)}, "readwrite");
      for (const row of ${JSON.stringify(rows)}) tx.objectStore(${JSON.stringify(keysStoreName)}).put(row);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onabort = () => reject(tx.error);
    };
  })`);
}

/** Every row of one of the app's databases, as text. */
const allOf = (
  name: string,
  store: string,
) => `new Promise((resolve, reject) => {
  const request = indexedDB.open(${JSON.stringify(name)});
  request.onerror = () => reject(request.error);
  request.onsuccess = () => {
    const db = request.result;
    const rows = db.transaction(${JSON.stringify(store)}).objectStore(${JSON.stringify(store)}).getAll();
    rows.onsuccess = () => { db.close(); resolve(JSON.stringify(rows.result)); };
    rows.onerror = () => { db.close(); reject(rows.error); };
  };
})`;
const lessonRows = allOf("history", "history");

async function same(
  visit: Visit,
  what: string,
  expression: string,
  before: string,
): Promise<void> {
  if ((await visit.page.evaluate<string>(expression)) !== before) {
    throw new Error(`Not so: ${what}`);
  }
}

export const learnEngineFlows: readonly Flow[] = [
  {
    id: "learn-history-parity",
    address: "/profile",
    fresh: true,
    reach:
      "With thirty lessons in this browser open Profile; then type in Read until Learn hands over, and open Profile again.",
    can: "Find every lesson, every unlocked letter and every chart as they were.",
    proof:
      "The kept lessons are the same to the byte. Profile's Learn part reads and draws the same before and after Learn hands over to the coach: the charts, the letters, how many of the 26 are unlocked, and the lessons, the time, the speed and the accuracy, for all time and for today. `learn-history-parity-before` and `learn-history-parity-after` are the two pictures.",
    run: async (visit, out) => {
      const { page } = visit;
      const now = Date.now();
      await visit.goTo("/robots.txt");
      await page.evaluate(
        seedExpression(
          { read: [], lessons: makeSeed(now).lessons },
          { overHistory: true },
        ),
      );
      // Of the charts what they are drawn from, as the pictures of two moments are not compared. The band also has the
      // score and the verses of Read, which do change here, so only Learn's own lines are taken from it.
      const learnPart = `(() => {
        const text = (e) => e.textContent.replace(/\\s+/g, " ").trim();
        const all = (selector) => [...document.querySelectorAll(selector)];
        const band = all(".gt-band__stats").map(text).join(" ");
        return {
          "charts": all("canvas").map((canvas) => canvas.toDataURL()),
          "letters": all("[data-code-point]").map((e) => e.outerHTML),
          "letters unlocked": band.match(/\\d+ of 26 letters unlocked/g) ?? [],
          "lessons and time": band.match(/[\\d,]+ lessons · .+? typed/g) ?? [],
          "summary numbers": all(".gt-readouts")
            .filter((list) => [...list.querySelectorAll("small")].some((e) => text(e) === "Lessons"))
            .flatMap((list) => [...list.children].map((e) => text(e.querySelector("small")) + ": " + text(e.querySelector("b")))),
        };
      })()`;
      type LearnPart = Readonly<Record<string, readonly string[]>>;
      const profile = async (moment: "before" | "after") => {
        await visit.goTo("/profile");
        await visit.check(
          "the charts are drawn",
          `document.querySelectorAll("canvas").length > 0`,
        );
        await delay(1500);
        await writeFile(
          join(out, `learn-history-parity-${moment}-${visit.width}.png`),
          await page.screenshot({ full: true }),
        );
        return await page.evaluate<LearnPart>(learnPart);
      };
      const lessons = await page.evaluate<string>(lessonRows);
      const before = await profile("before");
      // Nothing found is no comparison: every part has to be there before.
      const summary = before["summary numbers"];
      const missing = Object.keys(before).filter(
        (part) => before[part].length === 0,
      );
      if (missing.length > 0 || !summary.includes("Lessons: 30")) {
        throw new Error(
          `Not so: Profile shows the thirty lessons (nothing for: ${missing.join(", ")}; ${summary.join(", ")})`,
        );
      }
      await putRecord(visit, await sixWeeks(now));
      await visit.goTo("/learn");
      await visit.check("Learn has handed over", coachPage);
      const after = await profile("after");
      const changed = Object.keys(before).filter(
        (part) => JSON.stringify(before[part]) !== JSON.stringify(after[part]),
      );
      if (changed.length > 0) {
        const shown = changed
          .filter((part) => part !== "charts" && part !== "letters")
          .map(
            (part) => `${before[part].join(", ")} > ${after[part].join(", ")}`,
          );
        throw new Error(
          `Not so: Profile is the same (${[changed.join(", "), ...shown].join("; ")})`,
        );
      }
      await same(visit, "the kept lessons are the same", lessonRows, lessons);
    },
  },
];
