import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { countBible } from "@gutentype/challenge/lib/bible-count.ts";
import { fortyDaysRows } from "@gutentype/challenge/lib/fixtures.ts";
import { writeStrip } from "@gutentype/challenge/lib/strip.ts";
import { Pack } from "@gutentype/content";
import { type Flow, type Visit } from "./flows.ts";
import { capture } from "./read-counter-flows.ts";
import { seedExpression } from "./seed.ts";

/*
 * The strip of all 66 books on every page that has it, in a real browser: that the three marks differ by shape, that it
 * fits down to 280 pixels, and that a shared card carries it.
 */

const rows = fortyDaysRows();
const label = "5 of 66 books finished, 4 in progress";
const line = "5 of 66 books · 1,872 of 31,086 verses";
const card = "?pack=bsb&book=james&wpm=52&acc=97&date=2026-12-27";
const counted = `${card}&typed=1872&total=31086`;
const shared = `${counted}&books=${writeStrip(countBible(rows, Pack.BSB).books)}`;
/** 2 Thessalonians, the 53rd book, is the only one finished. */
const longest = `${card.replace("james", "2-thessalonians")}&typed=47&total=31086&books=${"0".repeat(52)}9${"0".repeat(13)}`;

async function fortyDaysIn(visit: Visit): Promise<void> {
  await visit.goTo("/robots.txt");
  await visit.page.evaluate(seedExpression({ read: rows, lessons: [] }));
}

const drawn = `[...document.querySelectorAll('[data-gt="bible-strip"] i')]`;

/** One strip, with all its marks, inside its place, each kind drawn in its own way. */
async function stripIsThere(visit: Visit): Promise<void> {
  await visit.check(
    `one strip that says "${label}"`,
    `(() => {
      const all = document.querySelectorAll('[data-gt="bible-strip"]');
      return all.length === 1 && all[0].getAttribute("aria-label") === "${label}";
    })()`,
  );
  await visit.check(
    "66 books, each at least two pixels wide, inside the strip's place",
    `(() => {
      const place = document.querySelector('[data-gt="bible-strip"]').parentElement.getBoundingClientRect();
      const boxes = ${drawn}.map((e) => e.getBoundingClientRect());
      return boxes.length === 66 && boxes.every((b) => b.width >= 2 && b.left >= place.left - 1 && b.right <= place.right + 1);
    })()`,
  );
  await visit.check(
    "finished is filled, in progress is hatched, not started is empty",
    `${drawn}.every((e) => {
      const filled = getComputedStyle(e).backgroundColor !== "rgba(0, 0, 0, 0)";
      const hatched = getComputedStyle(e, "::after").backgroundImage.startsWith("repeating-linear-gradient");
      return { done: filled && !hatched, work: !filled && hatched, new: !filled && !hatched }[e.dataset.state];
    })`,
  );
}

/** The share picture, beside the captures. */
async function keepPicture(
  visit: Visit,
  out: string,
  name: string,
  query: string,
): Promise<void> {
  await visit.answers(`/share.png${query}`, 200, "image/png");
  const response = await fetch(visit.url(`/share.png${query}`), {
    signal: AbortSignal.timeout(10_000),
  });
  await writeFile(
    join(out, `share-picture-${name}.png`),
    Buffer.from(await response.arrayBuffer()),
  );
}

/** Phones: all 66 books are inside the strip and on the screen, each with room inside, and nothing is wider than the page. */
async function fitsPhones(visit: Visit): Promise<void> {
  const { page, width } = visit;
  for (const phone of [390, 375, 360, 320, 280]) {
    await page.resize({ width: phone, height: 800 });
    await visit.check(
      `all 66 books are in sight at ${phone}`,
      `(() => {
        const strip = document.querySelector('[data-gt="bible-strip"]').getBoundingClientRect();
        const boxes = ${drawn}.map((e) => e.getBoundingClientRect());
        return strip.left >= 0 && strip.right <= ${phone} && boxes.length === 66 &&
          boxes.every((b) => b.width >= 1.5 && b.left >= strip.left - 0.5 && b.right <= strip.right + 0.5);
      })()`,
    );
    await visit.check(
      `no book is so thin that its outline fills it at ${phone}`,
      `${drawn}.every((e) => e.getBoundingClientRect().width - 2 * parseFloat(getComputedStyle(e).borderLeftWidth) >= 0.9)`,
    );
    if (phone >= 320) {
      await stripIsThere(visit);
      await visit.check(
        `the page fits at ${phone}`,
        `document.documentElement.scrollWidth <= ${phone}`,
      );
    }
  }
  await page.resize({ width, height: 900 });
}

export const stripFlows: readonly Flow[] = [
  {
    id: "strip-read",
    address: "/read",
    reach: "Open Read forty days in.",
    can: "See all 66 books in one line under the counter: which are finished, which are started and how far, and which are still to come.",
    proof:
      "The strip says 5 of 66 books finished, 4 in progress; the three marks are filled, hatched and empty; at 1440 the books and chapters stand on the number's line and end where the strip does; all 66 books are in sight on screens 390 to 280 pixels wide.",
    fresh: true,
    run: async (visit, out) => {
      await fortyDaysIn(visit);
      await visit.goTo("/read");
      await stripIsThere(visit);
      await visit.check(
        "the books and chapters stand beside the number where there is room, and under it on a phone",
        `(() => {
          const [n, parts, strip] = [".gt-tally .gt-bible__n", ".gt-tally .gt-bible__parts", ".gt-tally .gt-ribbon"].map((s) => document.querySelector(s).getBoundingClientRect());
          return ${visit.width} > 760
            ? parts.top < n.bottom && Math.abs(parts.right - strip.right) < 1
            : parts.top >= n.bottom;
        })()`,
      );
      await fitsPhones(visit);
      await capture(visit, out, "strip-read", "/read");
    },
  },
  {
    id: "strip-profile",
    address: "/profile",
    reach: "Open Profile forty days in.",
    can: "Read the verses typed first, in the band, and the same strip over each testament's own number.",
    proof:
      "The band starts with 1,872 of 31,086 verses typed; under The whole Bible stand the strip and the two testaments with 674 and 1,198 printed large; all 66 books are in sight on screens 390 to 280 pixels wide.",
    fresh: true,
    run: async (visit, out) => {
      await fortyDaysIn(visit);
      await visit.goTo("/profile");
      await stripIsThere(visit);
      await visit.check(
        "the band leads with the verses",
        `document.querySelector(".gt-band .gt-band__stats").textContent.startsWith("1,872 of 31,086 verses typed")`,
      );
      await visit.check(
        "each testament's number is large",
        `[...document.querySelectorAll(".gt-bybook__n b")].map((e) => e.textContent + getComputedStyle(e).fontSize).join() === "67434px,1,19834px"`,
      );
      await fitsPhones(visit);
      await capture(visit, out, "strip-profile", "/profile");
    },
  },
  {
    id: "strip-card",
    address: `/read/james, /share${shared}`,
    reach:
      "Open a finished book forty days in, then the link its card gives, then a link made before the card had the strip.",
    can: "See the finished book marked among all 66, on the card, on the shared page and in the picture.",
    proof: `Card, page and picture say "${line}" over the strip with James marked. An older link shows its card without the line and the strip.`,
    fresh: true,
    run: async (visit, out) => {
      const marked = `document.querySelector(".gt-share [data-here]")?.dataset.book === "james"`;
      await fortyDaysIn(visit);
      await visit.goTo("/read/james");
      await stripIsThere(visit);
      await visit.sees(line);
      await visit.check("James is marked", marked);
      await visit.check(
        "the link carries the strip",
        `document.querySelector('[data-gt="share-card"] input').value.endsWith("${shared.slice(shared.indexOf("&typed"))}")`,
      );
      await fitsPhones(visit);
      await capture(visit, out, "strip-card", "/read/james");

      await visit.goTo(`/share${shared}`);
      await stripIsThere(visit);
      await visit.sees(line);
      await visit.check("James is marked on the shared page", marked);
      await fitsPhones(visit);
      await capture(visit, out, "strip-share", `/share${shared}`);
      for (const [name, query] of [
        ["strip", shared],
        ["older", card],
      ]) {
        await keepPicture(visit, out, name, query);
      }

      await visit.goTo(`/share${card}`);
      await visit.sees("52 wpm", "December 27, 2026");
      await visit.check(
        "an older link's card has neither the line nor the strip",
        `document.querySelector('[data-gt="share-standing"], [data-gt="bible-strip"]') == null`,
      );
      await visit.goTo(`/share${shared}`);
    },
  },
  {
    id: "strip-waiting",
    address: "/read",
    reach: "Open Read signed out with scripts off: what the server sends.",
    can: "See the strip's place, and no mark that is not known yet.",
    proof: "66 dashed outlines, none filled, and nothing said about them.",
    fresh: true,
    run: async (visit) => {
      await visit.page.call("Emulation.setScriptExecutionDisabled", {
        value: true,
      });
      await visit.goTo("/read");
      await visit.check(
        "no book is marked",
        `(() => {
          const strip = document.querySelector('[data-gt="bible-strip"]');
          return strip.getAttribute("aria-hidden") === "true" && strip.getAttribute("aria-label") == null &&
            ${drawn}.length === 66 && ${drawn}.every((e) => getComputedStyle(e).borderTopStyle === "dashed" && getComputedStyle(e).backgroundColor === "rgba(0, 0, 0, 0)");
        })()`,
      );
    },
  },
  {
    id: "strip-long-name",
    address: `/share${longest}`,
    reach: "Open the card of the book with the longest name.",
    can: "Read the whole name over the strip.",
    proof:
      "2 Thessalonians ends inside the card, above the line and the strip; the picture is kept beside this capture.",
    fresh: true,
    run: async (visit, out) => {
      await visit.goTo(`/share${longest}`);
      await visit.check(
        "the name, the line and the strip stand under each other inside the card",
        `(() => {
          const box = (s) => document.querySelector(".gt-share " + s).getBoundingClientRect();
          const name = document.createRange();
          name.selectNodeContents(document.querySelector(".gt-share__title"));
          const letters = name.getBoundingClientRect(), strip = box(".gt-ribbon"), line = box('[data-gt="share-standing"]');
          const card = document.querySelector(".gt-share"), pad = parseFloat(getComputedStyle(card).paddingRight);
          const edge = card.getBoundingClientRect().right - pad + 1;
          return letters.right <= edge && strip.right <= edge && box(".gt-share__foot").right <= edge && box(".gt-share__title").bottom <= line.top + 1 && strip.bottom < box(".gt-share__foot").top;
        })()`,
      );
      await keepPicture(visit, out, "long-name", longest);
    },
  },
];
