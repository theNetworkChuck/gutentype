import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fortyDaysRows } from "@gutentype/challenge/lib/fixtures.ts";
import { type Flow, type Visit } from "./flows.ts";
import { makeSeed, type ReadRow, seedExpression } from "./seed.ts";
import { wearSkin } from "./typing-line.ts";
import { currentText } from "./typing-speed.ts";

/* The front page as the whole-Bible challenge (ISC-98, 101, 102 and 135). */

const continueLink = `document.querySelector('a[data-gt="continue"]:not(.gt-go--pending)')`;
const goes = (text: string) =>
  `${continueLink}?.textContent === ${JSON.stringify(text)}`;
const typedVerses = (typed: number) =>
  `document.querySelector('[data-gt="bible-counter"]')?.dataset.typed === "${typed}"`;
const at = (path: string) => `location.pathname === ${JSON.stringify(path)}`;
const caretVerse = (verse: number) =>
  `document.querySelector("[data-gt-active-verse]")?.dataset.gtActiveVerse === "${verse}"`;

/** Words that would say a book is closed until another one is done, looked for in all but the Bible's own words. */
const forcesOrder = `(() => {
  const page = document.body.cloneNode(true);
  for (const e of page.querySelectorAll("[data-gt-verse], [data-gt=verse], script, style")) e.remove();
  const said = page.textContent.match(
    /unlock\\w*|locked|comes first|read first|type first|before you can|in order to open|start with (?!learn)\\w+/i
  );
  const shut = page.querySelector('a[aria-disabled="true"], [data-gt-book] button:disabled');
  return said?.[0] ?? (shut != null ? "a link that is shut" : "");
})()`;

async function openToAnyone(visit: Visit): Promise<void> {
  const found = await visit.page.evaluate<string>(forcesOrder);
  if (found !== "") {
    throw new Error(
      `Not so: no order is asked for on ${await visit.page.evaluate("location.pathname")} (${found})`,
    );
  }
}

/** The front page of a browser that holds these verses and no others. */
async function frontOf(visit: Visit, read: readonly ReadRow[]): Promise<void> {
  await visit.goTo("/robots.txt"); // The app's own origin, and nothing running.
  await visit.page.evaluate(
    seedExpression(
      { read, lessons: makeSeed(Date.now()).lessons },
      { overHistory: true },
    ),
  );
  await visit.goTo("/");
  await visit.check("the verses are counted", `${continueLink} != null`);
}

/** Nothing in the band runs off the side: the band hides what is too wide, so the page's own width does not show it. */
const checkWidth = (visit: Visit) =>
  visit.check(
    "the band fits the window",
    `[...document.querySelectorAll('[data-gt="band"] *')].every((e) => {
      const range = document.createRange();
      range.selectNodeContents(e);
      return range.getBoundingClientRect().right <= innerWidth;
    })`,
  );

/** The whole page in both skins, and in gray, where a state must still be told by its word or shape. */
async function pictures(visit: Visit, out: string, name: string) {
  const { page, width } = visit;
  const picture = async (look: string) =>
    writeFile(
      join(out, `${name}-${look}-${width}.png`),
      await page.screenshot({ full: true }),
    );
  for (const skin of ["kraft", "night"]) {
    await wearSkin(visit, skin);
    await delay(300);
    await picture(skin);
    await page.call("Emulation.setEmulatedVisionDeficiency", {
      type: "achromatopsia",
    });
    await picture(`${skin}-gray`);
    await page.call("Emulation.setEmulatedVisionDeficiency", { type: "none" });
  }
}

export const frontFlows: readonly Flow[] = [
  {
    id: "front-challenge",
    address: "/",
    reach:
      "Open the address: in a browser that has never been here, and in one with forty days of typing.",
    can: "See how many verses the Bible has and how many are typed, press Start or Continue, open any of the 66 books, or go to Learn.",
    proof:
      "The address stays `/` at both widths. The first heading, the number and the button are on the screen without scrolling. New: 31,086 verses and Start at John 1:1. Forty days in: 1,872 typed and Continue at Genesis 13:11. All 66 books are links, and the Learn button opens a lesson at `/learn`.",
    fresh: true,
    run: async (visit, out) => {
      const { page } = visit;
      await visit.goTo("/");
      await visit.check("the address stays", at("/"));
      await visit.check(
        "the first heading is the challenge",
        `document.querySelector("h1, h2, h3").textContent === "Type the whole Bible"`,
      );
      await visit.check("Start is offered", goes("Start at John 1:1"));
      await visit.sees(
        "31,086",
        "verses to type, any book in any order",
        "Berean Standard Bible (BSB)",
        "Can’t touch-type yet?",
      );
      await visit.check(
        "the heading, the number and Start are on the first screen",
        `scrollY === 0 && ["h1", '[data-gt="bible-counter"]', '[data-gt="continue"]'].every((e) => {
          const { top, bottom } = document.querySelector(e).getBoundingClientRect();
          return top >= 0 && bottom <= innerHeight;
        })`,
      );
      await visit.check(
        "the title and the description say it too",
        `document.title === "Type the whole Bible · Gutentype" &&
         document.querySelector('meta[name="description"]').content.startsWith("Type the whole Bible: 31,086 verses")`,
      );
      await visit.check(
        "every book is a link",
        `new Set([...document.querySelectorAll('[data-gt="bible-shelf"] a')].map((e) => e.pathname)).size === 66`,
      );
      await openToAnyone(visit);
      await checkWidth(visit);
      await pictures(visit, out, "front-challenge-new");

      await frontOf(visit, fortyDaysRows());
      await visit.check("1,872 verses are counted", typedVerses(1872));
      await visit.check("Continue", goes("Continue at Genesis 13:11"));
      await visit.sees("1,872", "of 31,086 verses typed");
      await openToAnyone(visit);
      await checkWidth(visit);
      await pictures(visit, out, "front-challenge-forty-days");

      return async () => {
        await page.click(`document.querySelector('[data-gt="learn-link"] a')`);
        await visit.check("Learn opens", at("/learn"));
        await visit.check("a lesson is on the screen", currentText);
      };
    },
  },
  {
    id: "front-challenge-phone",
    address: "/, /read/john/1",
    reach:
      "Open the address with nothing typed and press Start, then the verse. At 390 px it is a phone, with a finger.",
    can: "Type the first letter of John 1:1 two presses after landing, with no sign-in.",
    proof:
      "The front page does not send a phone away. The first press opens John 1 at verse 1; after the second at most, the first letter typed is marked right.",
    fresh: true,
    run: async (visit) => {
      const { page, width } = visit;
      const phone = width < 640;
      if (phone) await page.touchScreen({ width, height: 844 });
      const press = (element: string) =>
        phone ? page.tap(element) : page.click(element);
      await visit.goTo("/");
      await visit.check("the address stays", at("/"));
      await visit.check("Start is offered", goes("Start at John 1:1"));
      await press(continueLink);
      await visit.check("John 1 opens", at("/read/john/1"));
      await visit.check("at verse 1", caretVerse(1));
      const [first] = await visit.keys();
      const takesKeys = `document.activeElement?.tagName === "TEXTAREA"`;
      if (!(await page.evaluate<boolean>(takesKeys))) {
        await press(`document.querySelector("[data-gt-active-verse] div[dir]")
          ?? document.querySelector("textarea").parentElement.querySelector("div[dir]")`);
        await visit.check("the verse takes the keys", takesKeys);
      }
      await visit.typeKeys([first]);
      await visit.checkLetters(1, 0);
    },
  },
  {
    id: "any-order",
    address: "/read/{book}, /read/{book}/{chapter}",
    reach:
      "With nothing typed, open every book from the front page, and a chapter in the middle of each.",
    can: "Type any chapter of any book, in any order.",
    proof:
      "All 66 books and all their chapters answer 200. The chapter opened in each book has a verse to type, and no page says that another book or chapter comes first.",
    fresh: true,
    windowOnly: true,
    run: async (visit) => {
      const { page } = visit;
      await visit.goTo("/");
      await visit.check("every book is there", `${continueLink} != null`);
      const books = await page.evaluate<string[]>(
        `[...document.querySelectorAll('[data-gt="bible-shelf"] a')].map((e) => e.pathname)`,
      );
      if (new Set(books).size !== 66) {
        throw new Error(`Not so: 66 books (${books.length})`);
      }
      const chapters = new Map<string, string[]>();
      for (const book of books) {
        const response = await fetch(visit.url(book), {
          signal: AbortSignal.timeout(10_000),
          redirect: "manual",
        });
        if (response.status !== 200) {
          throw new Error(`Not so: ${book} answers 200`);
        }
        const html = await response.text();
        chapters.set(book, [
          ...new Set(html.match(new RegExp(`${book}/\\d+(?=")`, "g"))),
        ]);
      }
      const all = [...chapters.values()].flat();
      if (all.length !== 1189) {
        throw new Error(`Not so: 1,189 chapters (${all.length})`);
      }
      // Ten at a time: the server is asked for every page of the Bible.
      for (let i = 0; i < all.length; i += 10) {
        await Promise.all(
          all.slice(i, i + 10).map((path) => visit.answers(path, 200)),
        );
      }
      for (const [book, paths] of chapters) {
        await page.goTo(visit.url(book));
        await visit.check(
          `${book} lists its chapters`,
          `document.querySelectorAll('main a[href^="${book}/"]').length >= ${paths.length}`,
        );
        await openToAnyone(visit);
        const path = paths[Math.floor(paths.length / 2)];
        await page.goTo(visit.url(path));
        await visit.check(`${path} has a verse to type`, currentText);
        await openToAnyone(visit);
      }
    },
  },
  {
    id: "continue",
    address: "/, /read/{book}/{chapter}",
    reach:
      "Press Continue on the front page, the last verse typed being John 5:2; then press Start with nothing typed.",
    can: "Go on at the next verse not typed yet, without looking for it.",
    proof:
      "The button says Continue at John 5:3 and the caret is on verse 3. With nothing typed it says Start at John 1:1 and the caret is on verse 1.",
    run: async (visit, out) => {
      const { page } = visit;
      await visit.goTo("/");
      await visit.check("67 verses are counted", typedVerses(67));
      await visit.check(
        "Continue names the verse",
        goes("Continue at John 5:3"),
      );
      await page.click(continueLink);
      await visit.check("John 5 opens", at("/read/john/5"));
      await visit.check("at verse 3", caretVerse(3));
      await delay(500);
      await writeFile(
        join(out, `continue-john-5-${visit.width}.png`),
        await page.screenshot({ full: false }),
      );

      await emptyRead(visit);
      await visit.goTo("/");
      await visit.check("Start names the verse", goes("Start at John 1:1"));
      await page.click(continueLink);
      await visit.check("John 1 opens", at("/read/john/1"));
      await visit.check("at verse 1", caretVerse(1));
      await delay(500);
    },
  },
];

/** Leaves the browser with no typed verse. */
async function emptyRead(visit: Visit): Promise<void> {
  await visit.goTo("/robots.txt");
  await visit.page.evaluate(`new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase("gutentype-read");
    request.onsuccess = () => resolve(true);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("The verses are still open"));
  })`);
}
