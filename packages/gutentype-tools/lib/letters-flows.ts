import { Pack } from "@gutentype/content";
import { seedBrowser } from "./coach-flows.ts";
import { type Flow, type Visit } from "./flows.ts";
import { capture } from "./read-counter-flows.ts";
import { coachSeed, seedExpression } from "./seed.ts";

/*
 * The letter lessons again and back to the coach (ISC-223 to ISC-225), and the keyboard line on a phone (ISC-226), in a
 * real browser.
 */

const toLetters = "Practice from the first letters";
const toCoach = "Back to the coach";

/** Everything the browser keeps of what the person typed, as one string. */
const kept = `(async () => {
  const out = {};
  for (const { name } of await indexedDB.databases()) {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open(name);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    for (const store of db.objectStoreNames) {
      out[name + "/" + store] = await new Promise((resolve, reject) => {
        const request = db.transaction(store).objectStore(store).getAll();
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result);
      });
    }
    db.close();
  }
  return JSON.stringify(out, (_, v) => ArrayBuffer.isView(v) ? [...v] : v);
})()`;

const lesson = `document.querySelector('[data-gt="letters-again"]') != null && document.querySelector("textarea") != null`;
const coach = `document.querySelector('[data-gt="learn-coach"]') != null`;

const note = `document.querySelector('[data-gt="keyboard-note"]')`;
const noteShows = (visit: Visit, shows: boolean) =>
  visit.check(
    `the keyboard line is ${shows ? "" : "not "}on the screen`,
    `((${note}?.offsetWidth ?? 0) > 0) === ${shows}`,
  );

export const lettersFlows: readonly Flow[] = [
  {
    id: "letters-again",
    address: "/learn",
    reach:
      "Past the letters, press Practice from the first letters at the end of Learn, reload, and press Back to the coach.",
    can: "Go through Keybr's lessons from the first six letters, and go back to the coach whenever you like.",
    proof:
      "The lesson has at most six different letters though all 26 were unlocked; a reload keeps it; the coach comes back; every stored verse, lesson and keystroke is the same as before.",
    fresh: true,
    run: async (visit, out) => {
      await seedBrowser(visit, await coachSeed(530, Date.now()));
      await visit.goTo("/learn");
      await visit.check("the coach is on the screen", coach);
      const before = await visit.page.evaluate<string>(kept);
      if (before.length < 10_000) throw new Error("Nothing was seeded");
      await capture(visit, out, "letters-coach", "/learn");
      await visit.pressButton(toLetters);
      await visit.check("the lesson is on the screen", lesson);
      const six = async () => {
        const letters = new Set(
          (await visit.keys()).filter((key) => /[a-z]/i.test(key)),
        );
        if (letters.size === 0 || letters.size > 6) {
          throw new Error(`Not six letters: ${[...letters].join("")}`);
        }
      };
      await six();
      await capture(visit, out, "letters-lesson", "/learn");
      await visit.goTo("/learn");
      await visit.check("a reload keeps the lesson", lesson);
      await six();
      await visit.pressButton(toCoach);
      await visit.check("the coach is back", coach);
      if ((await visit.page.evaluate<string>(kept)) !== before) {
        throw new Error("What the person typed is not as it was");
      }
    },
  },
  {
    id: "phone-keyboard-note",
    address: "/, /read, /read/john/3",
    reach:
      "Open the front page, Read and a chapter on a phone with nothing typed, then with a verse typed.",
    can: "See that the site works best with a real keyboard, and type on the phone all the same.",
    proof:
      "The line shows on a phone for someone with no verse, on all three pages. It is not there on a computer, nor once a verse is typed.",
    fresh: true,
    windowOnly: true,
    run: async (visit, out) => {
      const phone = visit.width < 640;
      if (phone) {
        await visit.page.touchScreen({ width: visit.width, height: 844 });
      }
      const pages = ["/", "/read", "/read/john/3"] as const;
      for (const [i, path] of pages.entries()) {
        await visit.goTo(path);
        await visit.check("the verses are counted", `${note} != null`);
        await noteShows(visit, phone);
        await capture(visit, out, `keyboard-note-${i + 1}`, path);
      }
      await visit.goTo("/robots.txt");
      await visit.page.evaluate(
        seedExpression({
          read: [
            {
              pack: Pack.BSB.id,
              book: "john",
              chapter: 1,
              verse: 1,
              speed: 260,
              accuracy: 0.97,
              ts: Date.now(),
            },
          ],
          lessons: [],
        }),
      );
      for (const path of pages) {
        await visit.goTo(path);
        await visit.check(
          "the verse is counted",
          `document.querySelector('[data-gt="bible-counter"], [data-gt="bible-standing"]')?.dataset.typed === "1"`,
        );
        await noteShows(visit, false);
      }
    },
  },
];
