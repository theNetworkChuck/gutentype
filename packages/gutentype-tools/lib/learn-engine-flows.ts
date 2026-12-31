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
import { pictures } from "./front-flows.ts";
import { makeSeed, seedExpression } from "./seed.ts";
import { wearSkin } from "./typing-line.ts";
import { currentText, keysFor } from "./typing-speed.ts";

/* Learn past the letters: the answer (ISC-160), a lesson's reason (ISC-154), and Learn's own history (ISC-175). */

const day = 86_400_000;
const one = (name: string) => `document.querySelector('[data-gt="${name}"]')`;
const answerPage = `${one("learn-answer")} != null`;
const reason = `${one("lesson-reason")}?.innerText.replace(/\\s+/g, " ").trim()`;

/** The numbers the picked drawing shows on the first screen: two then and now, the score, the place and of how many. */
const numbersDrawn = 7;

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
const readRows = allOf("gutentype-read-owned", "rows");
const recordRows = allOf(keysDbName, keysStoreName);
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

type ShownVerse = { readonly name: string; readonly text: string };

/** Every verse of a translation by its name, `John 1:1`. */
async function packVerses(pack: Pack): Promise<ReadonlyMap<string, string>> {
  const books = await Promise.all(
    pack.info.books.map(({ id }) => loadBook(pack, id)),
  );
  return new Map(
    books.flatMap(({ name, chapters }) =>
      chapters.flatMap((verses, c) =>
        verses.map((text, v) => [`${name} ${c + 1}:${v + 1}`, text] as const),
      ),
    ),
  );
}

/** Counted here from the text alone, so that a fault in the engine's own counting shows. */
function hits(id: string, text: string): number {
  const [level, value] = id.split(":");
  const lower = text.toLowerCase();
  switch (level) {
    case "letter":
      return lower.split(value).length - 1;
    case "word":
      return (lower.match(/[a-z]+(?:['’][a-z]+)*/g) ?? []).filter(
        (word) => word === value,
      ).length;
    default:
      throw new Error(`The made-up person has no weak spot such as ${id}`);
  }
}

/** Throws unless these are four whole verses, each of them denser in the spot than the translation is. */
function checkLesson(
  id: string,
  shown: readonly ShownVerse[],
  pack: ReadonlyMap<string, string>,
) {
  if (new Set(shown.map(({ name }) => name)).size !== 4) {
    throw new Error(`Not so: the lesson for ${id} has four verses`);
  }
  let count = 0;
  let keys = 0;
  for (const text of pack.values()) {
    count += hits(id, text);
    keys += text.length;
  }
  const usual = count / keys;
  const verses = shown.map(({ name, text }) => {
    const whole = pack.get(name);
    // The typing line draws its spaces as marks of their own.
    if (!whole || keysFor(text).join("") !== keysFor(whole).join("")) {
      throw new Error(`Not so: ${name} is a whole verse (${text})`);
    }
    const times = hits(id, whole) / whole.length / usual;
    if (!(times > 1)) {
      throw new Error(`Not so: ${name} has ${id} more often than usual`);
    }
    return { name, times };
  });
  return { id, usual, verses };
}

/** Waits until the page has asked for nothing new for a second. */
async function quiet(asked: readonly string[]): Promise<void> {
  for (let tries = 0; tries < 20; tries++) {
    const before = asked.length;
    await delay(1000);
    if (asked.length === before) return;
  }
  throw new Error("The page never stopped asking for more");
}

/** Both skins as the window shows them, and in gray. */
async function windowPictures(
  visit: Visit,
  out: string,
  name: string,
): Promise<void> {
  const { page, width } = visit;
  for (const skin of ["kraft", "night"]) {
    await wearSkin(visit, skin);
    await page.evaluate("scrollTo(0, 0)");
    await delay(300);
    for (const type of ["none", "achromatopsia"]) {
      await page.call("Emulation.setEmulatedVisionDeficiency", { type });
      await writeFile(
        join(
          out,
          `${name}-${skin}${type === "none" ? "" : "-gray"}-${width}.png`,
        ),
        await page.screenshot({ full: false }),
      );
    }
    await page.call("Emulation.setEmulatedVisionDeficiency", { type: "none" });
  }
}

export const learnEngineFlows: readonly Flow[] = [
  {
    id: "engine-learn-glance",
    address: "/learn",
    fresh: true,
    windowOnly: true,
    reach: "With six weeks of typing in Read in this browser, open Learn.",
    can: "Read in one word whether you are getting better, see the score, and start the next lesson; further down, every weak spot then and now, and the weeks.",
    proof: `The answer, the score and the button are on the screen without scrolling, with ${numbersDrawn} numbers at most. The answer says Better, with words a minute and keys right now and four weeks ago. The open spots have a lesson each, and the one that is gone is closed with its day.`,
    run: async (visit, out) => {
      await putRecord(visit, await sixWeeks(Date.now()));
      await visit.goTo("/learn");
      await visit.check("the answer page is there", answerPage);
      await visit.check(
        "it says Better",
        `${one("answer")}.dataset.answer === "better" && ${one("answer")}.innerText.includes("four weeks ago")`,
      );
      await visit.check(
        "the score is known",
        `/\\d/.test(${one("learn-glance")}.querySelector('[data-gt="score"]').textContent)`,
      );
      await visit.check(
        "the answer, the score and the button are on the first screen",
        `scrollY === 0 && ['[data-gt="answer"]', '[data-gt="score"]', '.gt-btn--main'].every((part) => {
          const { top, bottom, left, right } = ${one("learn-glance")}.querySelector(part).getBoundingClientRect();
          return top >= 0 && bottom <= innerHeight && left >= 0 && right <= innerWidth;
        })`,
      );
      await visit.check(
        `at most ${numbersDrawn} numbers are on it`,
        `${one("learn-glance")}.innerText.match(/\\d[\\d,.]*/g).length <= ${numbersDrawn}`,
      );
      await visit.check(
        "every open spot is named",
        `${JSON.stringify(slow.map(({ spot }) => `${spot.level}:${spot.value}`))}.every((id) => ${one("weak-spots")}.querySelector('[data-spot="' + id + '"] a') != null)`,
      );
      await visit.check(
        "the one that is gone is closed, with its day",
        `/Closed [A-Z][a-z]{2} \\d/.test(${one("closed-spots")}?.querySelector('[data-spot="word:that"]')?.innerText ?? "")`,
      );
      await windowPictures(visit, out, "engine-learn-glance");
      await pictures(visit, out, "engine-learn-page");
      await visit.page.evaluate("scrollTo(0, 0)");
    },
  },
  {
    id: "engine-lesson-reason",
    address: "/learn",
    fresh: true,
    reach: "On Learn's answer page press Practice, twenty times over.",
    can: "Type four verses picked for one weak spot, and read beside them why they were picked. At the end go on in Read, type them again or go back.",
    proof:
      "All 20 lessons name their spot, its words a minute beside the average, and the share of keys missed beside the average. A lesson typed to its end adds four Learn results, and no verse, no keystroke and no Bible count.",
    run: async (visit, out) => {
      const { page } = visit;
      await putRecord(visit, await sixWeeks(Date.now()));
      await visit.goTo("/learn");
      await visit.check("the answer page is there", answerPage);
      const links = `[...document.querySelectorAll('[data-gt="weak-spots"] a')]`;
      const spots = await page.evaluate<number>(`${links}.length`);
      if (spots === 0) throw new Error("Not so: there is a lesson to open");
      for (let n = 0; n < 20; n++) {
        await visit.check("the list is there", `${links}.length > 0`);
        const name = await page.evaluate<string>(
          `${links}[${n % spots}].closest("tr").querySelector("th").firstChild.textContent`,
        );
        await page.evaluate(`${links}[${n % spots}].click()`);
        await visit.check(
          `lesson ${n + 1} says what it is for`,
          `${reason}?.toLowerCase().includes(${JSON.stringify(`this lesson is for ${name.toLowerCase()}`)})`,
        );
        await visit.check(
          `lesson ${n + 1} has the speed and the misses beside the average`,
          `/words a minute Here \\d+ Average \\d+ .*missed keys Here \\d+% Average \\d+%/i.test(${reason})`,
        );
        await visit.check(
          `lesson ${n + 1} has a verse to type, and the reason is seen with it`,
          `(${currentText})?.length > 0 && ${one("lesson-reason")}.checkVisibility()`,
        );
        await visit.check(
          "the keys go to it",
          `document.activeElement?.tagName === "TEXTAREA"`,
        );
        if (n < 19) await page.evaluate("history.back()");
      }
      await pictures(visit, out, "engine-lesson");

      const verses = await page.evaluate<string>(readRows);
      const record = await page.evaluate<string>(recordRows);
      const lessons = JSON.parse(await page.evaluate<string>(lessonRows));
      await visit.startTyping();
      for (let i = 0; i < 4; i++) {
        await visit.check(
          `verse ${i + 1} is on the screen`,
          `${one("engine-lesson")}.innerText.toLowerCase().includes("verse ${i + 1} of 4")`,
        );
        // Two keys at once, on a busy machine, and Keybr takes the typing for a script's.
        await visit.typeKeys(await visit.keys(), 120);
      }
      await visit.check(
        "the lesson is finished",
        `${one("lesson-finished")} != null`,
      );
      await visit.check(
        "four results were added",
        `${lessonRows}.then((rows) => JSON.parse(rows).length === ${lessons.length + 4})`,
      );
      await same(visit, "no verse was added to Read", readRows, verses);
      await same(visit, "no keystroke was kept", recordRows, record);
    },
  },
  {
    id: "engine-lesson-offline",
    address: "/learn",
    fresh: true,
    reach:
      "With six weeks of typing in Read in this browser open Learn, take the network away, and press Practice, ten times over.",
    can: "Get a lesson of whole verses for a weak spot with no network at all.",
    proof:
      "On the site's own page, with every request blocked, ten lessons open. Each has four different whole verses of the translation, word for word, and each of the four has the named spot more often for its length than the whole translation has. The page asks nothing of any other site.",
    run: async (visit, out) => {
      const { page } = visit;
      const pack = await packVerses(Pack.BSB);
      await putRecord(visit, await sixWeeks(Date.now()));
      const origin = new URL(visit.origin).origin;
      const asked: string[] = [];
      await page.call("Network.enable");
      const stop = page.listen(({ method, params }) => {
        if (method === "Network.webSocketCreated") asked.push(params.url);
        if (method === "Network.requestWillBeSent") {
          const { url } = params.request;
          if (!url.startsWith("data:")) asked.push(url);
        }
      });
      try {
        await visit.goTo("/learn");
        await visit.check("the answer page is there", answerPage);
        await quiet(asked);
        await page.call("Network.setBlockedURLs", { urls: ["*"] });
        const loaded = asked.length;
        const blocked = await page.evaluate<boolean>(
          `fetch("/robots.txt", { cache: "no-store" }).then(() => false, () => true)`,
        );
        if (!blocked || asked.length === loaded) {
          throw new Error("Not so: requests are blocked, and seen");
        }
        const links = `[...document.querySelectorAll('[data-gt="weak-spots"] a')]`;
        const lessons: unknown[] = [];
        for (let n = 0; n < 10; n++) {
          await visit.check("the list is there", `${links}.length > 0`);
          const id = await page.evaluate<string>(`(() => {
            const link = ${links}[${n} % ${links}.length];
            const { spot } = link.closest("tr").dataset;
            link.click();
            return spot;
          })()`);
          await visit.check(
            `lesson ${n + 1} is there`,
            `(${currentText})?.length > 0 && ${one("lesson-to-type")}?.querySelectorAll("li").length === 3`,
          );
          const shown = await page.evaluate<ShownVerse[]>(`[
            {
              name: ${one("engine-lesson")}.querySelector(".gt-type__meta").textContent.match(/^(.+ \\d+:\\d+)/)[1],
              text: ${currentText},
            },
            ...[...${one("lesson-to-type")}.querySelectorAll("li")].map((li) => ({
              name: li.querySelector("small").textContent.trim(),
              text: li.querySelector("p").textContent,
            })),
          ]`);
          lessons.push(checkLesson(id, shown, pack));
          await page.evaluate("history.back()");
        }
        const elsewhere = asked.filter((url) => new URL(url).origin !== origin);
        await writeFile(
          join(out, `engine-lesson-offline-${visit.width}.json`),
          JSON.stringify(
            { lessons, askedOffline: asked.slice(loaded), elsewhere },
            null,
            1,
          ),
        );
        if (elsewhere.length > 0) {
          throw new Error(`Not so: no other site is asked (${elsewhere[0]})`);
        }
      } finally {
        stop();
      }
    },
  },
  {
    id: "learn-history-parity",
    address: "/profile",
    fresh: true,
    reach:
      "With thirty lessons in this browser open Profile; then type in Read until Learn hands over, and open Profile again.",
    can: "Find every lesson, every unlocked letter and every chart as they were.",
    proof:
      "The kept lessons are the same to the byte. Profile's Learn part reads and draws the same before and after Learn hands over to the engine: the charts, the letters, how many of the 26 are unlocked, and the lessons, the time, the speed and the accuracy, for all time and for today. `learn-history-parity-before` and `learn-history-parity-after` are the two pictures.",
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
      await visit.check("Learn has handed over", answerPage);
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
