import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fortyDaysRows } from "@gutentype/challenge/lib/fixtures.ts";
import { Pack } from "@gutentype/content";
import { type Flow, type Visit } from "./flows.ts";
import { type ReadRow, seedExpression } from "./seed.ts";

/*
 * The whole-Bible counter on Read, in a real browser: the same number on every Read page, Continue and the verse it
 * opens, the books' own numbers, and the finished-book card's standing (ISC-99, ISC-102, ISC-108, ISC-109).
 */

/** The counter's readout on `/read`, and its line of words in the band of a book and a chapter. */
const counter = `document.querySelector('[data-gt="bible-counter"][data-typed], [data-gt="bible-standing"]')`;
const go = `document.querySelector('[data-gt="continue"]')`;
const standing = "1,872 of 31,086 verses of the Bible typed";

const counts = (visit: Visit, typed: number, total = 31086) =>
  visit.check(
    `the counter is ${typed} of ${total}`,
    `${counter}?.dataset.typed === "${typed}" && ${counter}.dataset.total === "${total}"`,
  );

const current = (visit: Visit, verse: number) =>
  visit.check(
    `verse ${verse} is current`,
    `document.querySelector("[data-gt-active-verse]")?.dataset.gtActiveVerse === "${verse}"`,
  );

const goesTo = (visit: Visit, text: string) =>
  visit.check(
    `the button reads "${text}"`,
    `${go}?.textContent === ${JSON.stringify(text)}`,
  );

async function typeVerse(visit: Visit): Promise<void> {
  await visit.startTyping();
  await visit.typeKeys(await visit.keys());
}

async function wear(visit: Visit, skin: string): Promise<void> {
  const worn = `document.documentElement.dataset.color === "${skin}"`;
  if (!(await visit.page.evaluate<boolean>(worn))) {
    const folded = await visit.page.evaluate<boolean>(
      `document.querySelector(".gt-menu-btn").offsetWidth > 0`,
    );
    if (folded) await visit.pressButton("Menu");
    await visit.page.click(
      `[...document.querySelectorAll("button")].find((b) => b.offsetWidth && b.textContent.trim().toLowerCase() === "${skin}")`,
    );
    if (folded) await visit.pressButton("Menu");
  }
  await visit.check(skin, worn);
}

/** Every new screen in both skins, and each again without its hue. */
export async function capture(
  visit: Visit,
  out: string,
  name: string,
  path: string,
): Promise<void> {
  for (const skin of ["night", "kraft"]) {
    await visit.goTo(path);
    await wear(visit, skin);
    for (const [look, type] of [
      ["", "none"],
      ["-gray", "achromatopsia"],
    ]) {
      await visit.page.call("Emulation.setEmulatedVisionDeficiency", { type });
      await delay(200);
      await writeFile(
        join(out, `${name}-${skin}${look}-${visit.width}.png`),
        await visit.page.screenshot({ full: true }),
      );
    }
    await visit.page.call("Emulation.setEmulatedVisionDeficiency", {
      type: "none",
    });
    const wide = await visit.page.evaluate<number>(
      `document.documentElement.scrollWidth - document.documentElement.clientWidth`,
    );
    if (wide > 0) {
      throw new Error(`Not so: ${path} fits (${wide} px too wide)`);
    }
  }
}

/** Every verse the Berean Standard Bible can be typed in. */
function everyVerse(): readonly ReadRow[] {
  const pack = Pack.BSB;
  return pack.info.books.flatMap(({ id, chapters }) =>
    chapters.flatMap((count, c) =>
      Array.from({ length: count }, (_, v) => v + 1)
        .filter((verse) => !pack.isOmitted(id, c + 1, verse))
        .map((verse) => ({
          pack: pack.id,
          book: id,
          chapter: c + 1,
          verse,
          speed: 260,
          accuracy: 0.97,
          ts: Date.UTC(2026, 11, 27),
        })),
    ),
  );
}

export const readCounterFlows: readonly Flow[] = [
  {
    id: "read-start",
    address: "/read",
    reach: "Open Read in a browser that has never been here.",
    can: "Press Start, or open any book.",
    proof:
      "The counter is 0 of 31,086, the button reads Start at John 1:1 and opens that verse, and every book is a link.",
    fresh: true,
    run: async (visit) => {
      await visit.goTo("/read");
      await counts(visit, 0);
      await goesTo(visit, "Start at John 1:1");
      await visit.check(
        "66 books to open",
        `document.querySelectorAll('[data-gt-book] a[href^="/read/"]').length === 66`,
      );
      await visit.page.click(go);
      await visit.check("John 1 opens", `location.pathname === "/read/john/1"`);
      await current(visit, 1);
      await visit.goTo("/read");
    },
  },
  {
    id: "read-continue",
    address: "/read, /read/john/5",
    reach:
      "Press Continue on Read, type the verse it opens, reload, then type that verse again.",
    can: "Go on in the chapter typed last, and see each new verse counted.",
    proof:
      "Continue opens John 5:3. Typing it takes the counter from 67 to 68 on the chapter and on Read; typing it again leaves 68. After a reload the next open verse is current.",
    run: async (visit) => {
      await visit.goTo("/read");
      await counts(visit, 67);
      await goesTo(visit, "Continue at John 5:3");
      await visit.page.click(go);
      await current(visit, 3);
      await counts(visit, 67);
      await typeVerse(visit);
      await current(visit, 5);
      await counts(visit, 68);
      await delay(500);
      await visit.page.reload();
      await current(visit, 5);
      await visit.page.click(
        `document.querySelector('[data-gt-verse="3"] button')`,
      );
      await current(visit, 3);
      await typeVerse(visit);
      await current(visit, 5);
      await counts(visit, 68);
      await delay(500);
      await visit.goTo("/read");
      await counts(visit, 68);
      await goesTo(visit, "Continue at John 5:5");
    },
  },
  {
    id: "read-continue-other-translation",
    address: "/read",
    reach:
      "Type in the Berean Standard Bible, switch to the King James Version, and press Continue on Read.",
    can: "Go on where the other translation left off.",
    proof:
      "The counter keeps its 67 verses, now of 31,102, and Continue opens John 5:3, though John 5:1 is not typed in the King James Version. John's own page goes on at John 5:3 too, with chapter 1 finished and chapter 5 in progress.",
    run: async (visit, out) => {
      await visit.goTo("/translations");
      await visit.pressButton("Use the King James Version");
      await visit.sees("Use the Berean Standard Bible");
      await visit.goTo("/read");
      await counts(visit, 67, 31102);
      await goesTo(visit, "Continue at John 5:3");
      await visit.page.click(go);
      await current(visit, 3);
      await visit.goTo("/read/john");
      await visit.sees(
        "53 of 879 verses typed",
        "0 of 879 verses typed in the KJV",
      );
      await goesTo(visit, "Continue at John 5:3");
      await visit.check(
        "the chapters are marked as Read counts them",
        `[1, 5, 2].map((n) => document.querySelector('[data-gt-chapter="' + n + '"] a').dataset.state).join() === "done,work,new"`,
      );
      await capture(visit, out, "read-kjv", "/read");
      await capture(visit, out, "read-kjv-book", "/read/john");
    },
  },
  {
    id: "read-all-typed",
    address: "/read",
    reach: "Open Read with every verse of the Bible typed.",
    can: "See that the whole Bible is done, and open any book.",
    proof:
      "The counter is 31,086 of 31,086 with 66 of 66 books; the top card says every book is finished and has no button; no book is left open.",
    fresh: true,
    run: async (visit, out) => {
      await visit.goTo("/robots.txt");
      await visit.page.evaluate(
        seedExpression({ read: everyVerse(), lessons: [] }),
      );
      await visit.goTo("/read");
      await counts(visit, 31086);
      await visit.sees(
        "66 of 66 books · 1,189 of 1,189 chapters",
        "Every book",
        "66 of 66 books done",
      );
      await visit.check("no Continue", `${go} == null`);
      await visit.check(
        "every book is finished",
        `document.querySelectorAll('[data-gt-book] a[data-state="done"]').length === 66`,
      );
      await capture(visit, out, "read-all-typed", "/read");
    },
  },
  {
    id: "read-forty-days",
    address: "/read, /read/genesis, /read/genesis/13, /read/james",
    reach: "Open Read, a book, a chapter and a finished book forty days in.",
    can: "See the whole-Bible count, each testament's and each book's, and the finished book's card with the count on it.",
    proof:
      "Every page says 1,872 of 31,086; the books' verses add up to it; the card and its link carry it. Captured in Night and Kraft, each in grayscale too.",
    fresh: true,
    run: async (visit, out) => {
      const { page } = visit;
      await visit.goTo("/robots.txt");
      await page.evaluate(
        seedExpression({ read: fortyDaysRows(), lessons: [] }),
      );
      await visit.goTo("/read");
      await counts(visit, 1872);
      await goesTo(visit, "Continue at Genesis 13:11");
      await visit.check(
        "the books add up to the whole",
        `[0, 1].map((i) => [...document.querySelectorAll('[data-gt="book-verses"]')]
          .reduce((sum, e) => sum + Number(e.textContent.replaceAll(",", "").match(/\\d+/g)[i]), 0))
          .join() === "1872,31086"`,
      );
      await capture(visit, out, "read", "/read");
      await visit.goTo("/read/genesis");
      await counts(visit, 1872);
      await capture(visit, out, "read-book", "/read/genesis");
      await visit.goTo("/read/genesis/13");
      await counts(visit, 1872);
      await capture(visit, out, "read-chapter", "/read/genesis/13");
      await visit.goTo("/read/james");
      await visit.sees(standing);
      await visit.check(
        "the link carries the standing",
        `document.querySelector('[data-gt="share-card"] input').value.includes("&typed=1872&total=31086&books=")`,
      );
      await capture(visit, out, "read-finished", "/read/james");
    },
  },
  {
    id: "share-standing",
    address:
      "/share?pack=bsb&book=james&wpm=52&acc=97&date=2026-12-27&typed=1872&total=31086",
    reach: "Open the link someone copied from their card.",
    can: "See how much of the Bible they have typed, on the page and in the picture.",
    proof:
      "The card says 1,872 of 31,086 verses; `/share.png` with the same fields is a PNG, another one than for a link made before the card had the count, which still answers.",
    fresh: true,
    run: async (visit) => {
      const old = "?pack=bsb&book=james&wpm=52&acc=97&date=2026-12-27";
      const now = `${old}&typed=1872&total=31086`;
      const picture = async (query: string) => {
        await visit.answers(`/share.png${query}`, 200, "image/png");
        const response = await fetch(visit.url(`/share.png${query}`), {
          signal: AbortSignal.timeout(10_000),
        });
        return Buffer.from(await response.arrayBuffer());
      };
      if ((await picture(old)).equals(await picture(now))) {
        throw new Error("Not so: the picture shows the count");
      }
      await visit.goTo(`/share${old}`);
      await visit.sees("52 wpm", "December 27, 2026");
      await visit.check(
        "an older link's card has no count",
        `document.querySelector('[data-gt="share-standing"]') == null`,
      );
      await visit.goTo(`/share${now}`);
      await visit.sees("52 wpm", standing);
    },
  },
];
