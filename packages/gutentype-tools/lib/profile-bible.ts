import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Pack } from "@gutentype/content";
import { type Flow, type Visit } from "./flows.ts";

/* Profile's whole-Bible counter and its breakdown (ISC-99, ISC-108), and its three book marks without hue (ISC-86). */

type Tally = readonly [typed: number, total: number];

type Standing = {
  readonly counter: Tally;
  readonly testaments: readonly {
    readonly id: string;
    readonly tally: Tally;
    readonly books: readonly {
      readonly id: string;
      readonly mark: string;
      readonly tally: Tally;
    }[];
  }[];
};

/** What the page shows, as numbers; null until the verses are counted. */
const standing = `(() => {
  const counter = document.querySelector('[data-gt="whole-bible"] [data-gt="bible-counter"][data-typed]');
  if (counter == null) return null;
  const tally = (e) => /([\\d,]+) of ([\\d,]+)/.exec(e.textContent).slice(1).map((n) => Number(n.replaceAll(",", "")));
  return {
    counter: [Number(counter.dataset.typed), Number(counter.dataset.total)],
    testaments: [...document.querySelectorAll("[data-gt-testament]")].map((part) => ({
      id: part.dataset.gtTestament,
      tally: tally(part.querySelector(".gt-bybook__n")),
      books: [...part.querySelectorAll("[data-gt-book]")].map((row) => ({
        id: row.dataset.gtBook,
        mark: row.querySelector(".gt-sym").dataset.sym,
        tally: tally(row),
      })),
    })),
  };
})()`;

function same(what: string, got: unknown, wanted: unknown) {
  const [a, b] = [got, wanted].map((value) => JSON.stringify(value));
  if (a !== b) {
    throw new Error(`Not so: ${what} (${a}, not ${b})`);
  }
}

const sum = (parts: readonly { readonly tally: Tally }[]): Tally => [
  parts.reduce((all, { tally }) => all + tally[0], 0),
  parts.reduce((all, { tally }) => all + tally[1], 0),
];

async function pickSkin(visit: Visit, skin: string): Promise<void> {
  const { page } = visit;
  const picked = `document.documentElement.dataset.color === "${skin}"`;
  if (!(await page.evaluate(picked))) {
    const folded = await page.evaluate(
      `document.querySelector(".gt-menu-btn").offsetWidth > 0`,
    );
    if (folded) await visit.pressButton("Menu");
    await page.click(
      `[...document.querySelectorAll("button")].find((b) => b.offsetWidth && b.textContent.trim().toLowerCase() === "${skin}")`,
    );
    if (folded) await visit.pressButton("Menu");
  }
  await visit.check(`the ${skin} skin`, picked);
}

/** The whole page in both skins, each in colour and in gray. */
async function capture(visit: Visit, out: string, name: string): Promise<void> {
  const { page, width } = visit;
  for (const skin of ["night", "kraft"]) {
    await pickSkin(visit, skin);
    await visit.check(
      "the charts are drawn",
      `document.querySelectorAll("canvas").length >= 5`,
    );
    for (const [type, suffix] of [
      ["none", ""],
      ["achromatopsia", "-gray"],
    ]) {
      await page.call("Emulation.setEmulatedVisionDeficiency", { type });
      await page.evaluate("scrollTo(0, 0)"); // The bar at the top follows the page.
      await writeFile(
        join(out, `${name}-${skin}${suffix}-${width}.png`),
        await page.screenshot({ full: true }),
      );
    }
    await page.call("Emulation.setEmulatedVisionDeficiency", { type: "none" });
  }
}

export const profileBibleFlows: readonly Flow[] = [
  {
    id: "profile-bible",
    address: "/profile",
    reach: "Press Profile in the nav, with 67 verses typed.",
    can: "See how much of the whole Bible is typed, by testament and by book, and show the books not started yet.",
    proof:
      "67 of 31,086; the started books are John, half-marked, and 3 John, ticked; Show all lists 66 books in Bible order whose verses sum to the testaments and to the whole.",
    run: async (visit, out) => {
      await visit.goTo("/profile");
      const started = await visit.page.until<Standing>(standing);
      same("67 verses typed", started.counter, [67, 31_086]);
      same(
        "the books started and their marks",
        started.testaments.map(({ id, books }) => [
          id,
          ...books.map(({ id, mark, tally }) => [id, mark, tally[0]]),
        ]),
        [["old"], ["new", ["john", "half", 53], ["3-john", "tick", 14]]],
      );
      await capture(visit, out, "profile-bible-started");
      for (const id of ["old", "new"]) {
        await visit.page.click(
          `document.querySelector('[data-gt-testament="${id}"] button')`,
        );
      }
      await visit.check(
        "66 books",
        `document.querySelectorAll('[data-gt="by-book"] [data-gt-book]').length === 66`,
      );
      const all = await visit.page.until<Standing>(standing);
      same(
        "Bible order",
        all.testaments.flatMap(({ books }) => books.map(({ id }) => id)),
        Pack.BSB.info.books.map(({ id }) => id),
      );
      for (const testament of all.testaments) {
        same(
          `the ${testament.id} books' sum`,
          sum(testament.books),
          testament.tally,
        );
      }
      same("the testaments' sum", sum(all.testaments), all.counter);
      same(
        "every mark",
        [
          ...new Set(
            all.testaments.flatMap(({ books }) => books.map((b) => b.mark)),
          ),
        ].sort(),
        ["half", "ring", "tick"],
      );
      await capture(visit, out, "profile-bible-all");
    },
  },
  {
    id: "profile-bible-new",
    address: "/profile",
    reach: "Press Profile in a browser that has never typed.",
    can: "See the whole Bible still to type.",
    proof: "0 of 31,086, and no book started in either testament.",
    fresh: true,
    run: async (visit, out) => {
      await visit.goTo("/profile");
      const { counter, testaments } =
        await visit.page.until<Standing>(standing);
      same("nothing typed", counter, [0, 31_086]);
      same(
        "no book started",
        testaments.map(({ books }) => books.length),
        [0, 0],
      );
      await visit.sees("No book started yet.");
      await capture(visit, out, "profile-bible-new");
    },
  },
];
