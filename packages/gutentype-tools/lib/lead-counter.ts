import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { type Flow } from "./flows.ts";

/*
 * The front page's whole-Bible number on a phone. The band hides what runs past it, so the page's own width never shows
 * a number that is cut off: this measures the letters themselves.
 */

const phones = [390, 375, 360, 320];

/** What `<BibleCounter>` draws at its "lead" size; `bible-counter.test.ts` holds this to the real one. */
export const leadCounter = (
  number: string,
  words: string,
  parts: string,
): string =>
  `<div class="gt-bible gt-bible--lead"><div class="gt-bible__n"><b>${number}</b> <span>${words}</span></div><div class="gt-bible__parts">${parts}</div></div>`;

export const leadCounters = {
  "a new person": leadCounter(
    "31,086",
    "verses to type, any book in any order",
    "0 typed · 0 of 66 books · 0 of 1,189 chapters",
  ),
  "40 days in": leadCounter(
    "1,872",
    "of 31,086 verses typed",
    "5 of 66 books · 71 of 1,189 chapters",
  ),
  "all of KJV": leadCounter(
    "31,102",
    "of 31,102 verses typed",
    "66 of 66 books · 1,189 of 1,189 chapters",
  ),
};

export type Fit = {
  /** Where the band's own padding starts, and where the letters of the three lines end. */
  readonly edge: number;
  readonly ends: readonly number[];
  readonly start: number;
  readonly starts: readonly number[];
  readonly size: number;
};

/** Puts a counter alone in the page's own band and measures its letters. */
export const measureLead = (html: string, skin: string) => `(async () => {
  document.documentElement.dataset.color = "${skin}";
  const wrap = document.querySelector(".gt-band .gt-wrap");
  wrap.innerHTML = '<div>' + ${JSON.stringify(html)} + '</div>';
  await document.fonts.ready;
  const box = wrap.getBoundingClientRect(), pad = getComputedStyle(wrap);
  const lines = [...wrap.querySelectorAll("b, span, .gt-bible__parts")].map((e) => {
    const letters = document.createRange();
    letters.selectNodeContents(e);
    return letters.getBoundingClientRect();
  });
  return {
    start: box.left + parseFloat(pad.paddingLeft),
    edge: box.right - parseFloat(pad.paddingRight),
    starts: lines.map((r) => r.left),
    ends: lines.map((r) => r.right),
    size: parseFloat(getComputedStyle(wrap.querySelector("b")).fontSize),
  };
})()`;

/** The most verses a pack can be typed in: KJV's. */
const most = 31_102;

/** Finds the widest count there can be, by measuring every one of them as the number on the page. */
export const widestCount = `(() => {
  const number = document.querySelector(".gt-bible--lead b");
  const counts = Array.from({ length: ${most} }, (_, i) => {
    const count = document.createElement("div");
    count.style.width = "max-content";
    count.textContent = (i + 1).toLocaleString("en-US");
    return count;
  });
  number.replaceChildren(...counts);
  const widths = counts.map((count) => count.getBoundingClientRect().width);
  const widest = widths.reduce((a, width, i) => (width > widths[a] ? i : a), 0);
  return counts[widest].textContent;
})()`;

export const leadCounterFlows: readonly Flow[] = [
  {
    id: "lead-counter-fits",
    address: "/read",
    reach:
      "Nothing to press: the check puts the front page's counter in the band, at 1440 and at four phone widths (390, 375, 360, 320), in both skins.",
    can: "Read the whole number of verses and the two lines under it.",
    proof:
      "The letters of all three lines end inside the band's padding, for a new person, 40 days in, all of KJV and the widest count from 1 to 31,102, found by measuring each one. At 1440 the number is 176 px tall.",
    fresh: true,
    windowOnly: true,
    run: async (visit, out) => {
      const { page } = visit;
      await visit.goTo("/read");
      const wrong: string[] = [];
      for (const width of visit.width === 1440 ? [1440] : phones) {
        await page.resize({ width, height: 844 });
        for (const skin of ["night", "kraft"]) {
          await page.evaluate(measureLead(leadCounters["all of KJV"], skin));
          const widest = await page.evaluate<string>(widestCount);
          const counters = {
            ...leadCounters,
            [`the widest number (${widest})`]: leadCounter(
              widest,
              "of 31,102 verses typed",
              "66 of 66 books · 1,189 of 1,189 chapters",
            ),
          };
          for (const [who, html] of Object.entries(counters)) {
            const fit = await page.evaluate<Fit>(measureLead(html, skin));
            const name = `${who}, ${skin}, ${width}`;
            const end = Math.max(...fit.ends);
            if (end > fit.edge || Math.min(...fit.starts) < fit.start) {
              wrong.push(`${name}: ends at ${end}, the band at ${fit.edge}`);
            }
            if (width === 1440 && fit.size !== 176) {
              wrong.push(`${name}: ${fit.size} px tall`);
            }
          }
          // The new person's number, the one every visitor sees first.
          await page.evaluate(measureLead(leadCounters["a new person"], skin));
          await writeFile(
            join(out, `lead-counter-fits-${skin}-${width}.png`),
            await page.screenshot({ full: false }),
          );
        }
      }
      if (wrong.length > 0) throw new Error(wrong.join("; "));
    },
  },
];
