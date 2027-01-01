import { setTimeout as delay } from "node:timers/promises";
import { Pack } from "@gutentype/content";
import { type Flow, type Visit } from "./flows.ts";
import { capture } from "./read-counter-flows.ts";
import { type ReadRow, seedExpression } from "./seed.ts";

/*
 * Five verses make the day count (ISC-213, ISC-215), and Bible in a Year from joining it to the end of Day 1 (ISC-217
 * to ISC-220), in a real browser with real keys.
 */

const rows = (
  book: string,
  chapter: number,
  from: number,
  to: number,
  ts: number,
): ReadRow[] =>
  Array.from({ length: to - from + 1 }, (_, i) => ({
    pack: Pack.BSB.id,
    book,
    chapter,
    verse: from + i,
    speed: 260,
    accuracy: 0.97,
    ts,
  }));

async function seed(visit: Visit, read: readonly ReadRow[]): Promise<void> {
  await visit.goTo("/robots.txt");
  await visit.page.evaluate(seedExpression({ read, lessons: [] }));
}

const bar = `document.querySelector('[data-gt="goal-bar"]')`;
const line = `document.querySelector('[data-gt="year-line"]')`;
const card = `document.querySelector('[data-gt="year-card"]')`;

const barSays = (visit: Visit, words: string) =>
  visit.check(
    `the goal bar says "${words}"`,
    `${bar}?.textContent.trim() === ${JSON.stringify(words)}`,
  );

const onward = `document.querySelector('[data-gt="chapter-result"] [data-gt="continue"]')`;

const lineSays = (visit: Visit, words: string) =>
  visit.check(
    `the plan's line says "${words}"`,
    `${line}?.textContent.replace(/\\s+/g, " ").includes(${JSON.stringify(words)})`,
  );

async function typeVerse(visit: Visit): Promise<void> {
  const keys = await visit.keys(); // Waits for the text.
  await visit.startTyping();
  await visit.typeKeys(keys);
}

async function join(visit: Visit): Promise<void> {
  await visit.goTo("/year");
  await visit.page.click(`document.querySelector('[data-gt="year-join"]')`);
  await visit.check(
    "it is Day 1",
    `document.querySelector('[data-gt="year"]')?.dataset.joined === "yes"`,
  );
}

export const yearFlows: readonly Flow[] = [
  {
    id: "five-verses",
    address: "/read/john/11",
    reach: "With four verses typed today, type a fifth.",
    can: "See the day count at the fifth verse, and the streak with it.",
    proof:
      "The bar goes from 4 of 5 verses to Goal met, the line announces it, and the front page says the same after it is loaded anew.",
    fresh: true,
    run: async (visit) => {
      await seed(visit, rows("john", 11, 31, 34, Date.now()));
      await visit.goTo("/read/john/11?verse=35");
      await barSays(visit, "4 of 5 verses today");
      await typeVerse(visit); // "Jesus wept."
      await barSays(visit, "Goal met: 5 verses today");
      await visit.check(
        "it is announced",
        `document.querySelector('[data-gt="goal-met"]')?.textContent === "Goal met. Streak: 1 day."`,
      );
      await delay(500);
      await visit.goTo("/");
      await barSays(visit, "Goal met: 5 verses today");
      await visit.sees("1 day in a row");
    },
  },
  {
    id: "year-join",
    address: "/, /year",
    reach:
      "From the front page open the plan of Bible in a Year, join it, reload, and leave it again.",
    can: "See what the program is and all its days before joining, join with one button, and leave.",
    proof:
      "365 days are listed. Joining makes today Day 1 with Genesis 1–2 and Matthew 1; a reload and the front page keep it; the button opens Genesis 1:1. Leaving takes the front page back to the offer.",
    fresh: true,
    run: async (visit, out) => {
      await visit.goTo("/");
      await capture(visit, out, "year-front-offer", "/");
      await visit.page.click(`${card}.querySelector("a")`);
      await visit.sees("Your streak does not depend on it");
      await visit.check(
        "365 days",
        `document.querySelectorAll('[data-gt="year-plan"] > li').length === 365`,
      );
      await capture(visit, out, "year-offer", "/year");
      await join(visit);
      await visit.sees("Day 1 of 365", "0 of 365 days done");
      await delay(300);
      await visit.page.reload();
      await visit.sees("Day 1 of 365");
      await capture(visit, out, "year-joined", "/year");
      await capture(visit, out, "year-front-joined", "/");
      await visit.check(
        "the front page has today",
        `${card}.dataset.day === "1" && /Genesis 1–2.*Matthew 1/s.test(${card}.textContent)`,
      );
      await visit.page.click(`${card}.querySelector('[data-gt="year-go"]')`);
      await visit.check(
        "Genesis 1 opens",
        `location.pathname + location.search === "/read/genesis/1?verse=1"`,
      );
      await lineSays(visit, "Day 1 · 0 of 81 verses");
      await visit.goTo("/year");
      await visit.pressButton("Leave Bible in a Year");
      await visit.pressButton("Leave");
      await visit.check(
        "the offer is back",
        `document.querySelector('[data-gt="year"]')?.dataset.joined === "no"`,
      );
      await delay(300);
      await visit.goTo("/");
      await visit.check(
        "on the front page too",
        `${card}?.dataset.joined === "no"`,
      );
    },
  },
  {
    id: "year-read",
    address: "/read/genesis/2, /read/matthew/1",
    reach:
      "On Day 1, type the last verse of Genesis 2, go on to Matthew 1 from there, and type its last verse.",
    can: "Be led from one part of the day to the next, and told when the day is done.",
    proof:
      "After Genesis 2:25 the chapter's button goes to Matthew 1:1. After Matthew 1:25 the chapter, the plan and the front page say that Day 1 is done. The days behind, when there are some, are links.",
    fresh: true,
    run: async (visit, out) => {
      const ts = Date.now() - 3 * 86_400_000; // Typed before joining: they count all the same.
      await seed(visit, [
        ...rows("genesis", 1, 1, 31, ts),
        ...rows("genesis", 2, 1, 24, ts),
        ...rows("matthew", 1, 2, 24, ts),
      ]);
      await join(visit);
      await visit.goTo("/read/genesis/2");
      await lineSays(visit, "Day 1 · 78 of 81 verses");
      await typeVerse(visit);
      await lineSays(visit, "Day 1 · 79 of 81 verses");
      await visit.check(
        "the result goes on with the day",
        `${onward}?.textContent === "Go on to Matthew 1"`,
      );
      await capture(visit, out, "year-chapter-next", "/read/genesis/2");
      await visit.page.click(onward);
      await visit.check(
        "Matthew 1 opens",
        `location.pathname + location.search === "/read/matthew/1?verse=1"`,
      );
      await typeVerse(visit);
      await lineSays(visit, "Day 1 · 80 of 81 verses");
      await typeVerse(visit);
      await lineSays(visit, "Day 1 is done");
      await capture(visit, out, "year-chapter-done", "/read/matthew/1");
      await visit.goTo("/");
      await visit.sees("Day 1 is done");
      await visit.goTo("/year");
      await visit.sees("1 of 365 days done", "Day 1 is done");
      // Ten days in, with one done.
      await visit.page.evaluate(`(() => {
        const settings = JSON.parse(localStorage.getItem("settings"));
        const start = new Date();
        start.setDate(start.getDate() - 9);
        settings["gutentype.year"] = start.toLocaleDateString("sv-SE");
        localStorage.setItem("settings", JSON.stringify(settings));
      })()`);
      await visit.goTo("/year");
      await visit.sees("Day 10 of 365", "Still open", "and 2 more");
      await visit.check(
        "the list of days opens at today",
        `(() => {
          const list = document.querySelector('[data-gt="year-plan"]').getBoundingClientRect();
          const row = document.querySelector('[data-gt="year-plan"] [aria-current]').getBoundingClientRect();
          return row.top >= list.top && row.bottom <= list.bottom;
        })()`,
      );
      await capture(visit, out, "year-ten-days", "/year");
      await visit.page.click(
        `document.querySelector('[data-gt="year-open"] a')`,
      );
      await visit.check(
        "Day 2 opens where it starts",
        `location.pathname + location.search === "/read/genesis/3?verse=1"`,
      );
    },
  },
];
