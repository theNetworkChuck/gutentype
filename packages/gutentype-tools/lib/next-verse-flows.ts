import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { Pack } from "@gutentype/content";
import { type Flow, type Visit } from "./flows.ts";
import { type ReadRow, seedExpression } from "./seed.ts";
import { wearSkin } from "./typing-line.ts";

/*
 * One next verse (ISC-101, ISC-102): the front page, Read, a book's page and the chapter page name the same verse, its
 * address alone opens it, and typing on from there never walks into a verse typed in the other translation.
 */

const go = `document.querySelector('a[data-gt="continue"]:not(.gt-go--pending)')`;

const row = (
  pack: Pack,
  book: string,
  chapter: number,
  verse: number,
  ts: number,
): ReadRow => ({
  pack: pack.id,
  book,
  chapter,
  verse,
  speed: 250,
  accuracy: 0.97,
  ts: Date.UTC(2026, 11, 20, 12, ts),
});

/** Jude in the Berean Standard Bible, from one verse on. */
const jude = (from: number, ts: number): ReadRow[] =>
  Array.from({ length: 26 - from }, (_, i) =>
    row(Pack.BSB, "jude", 1, from + i, ts),
  );

/** Every verse of a book that a translation has. */
const whole = (pack: Pack, book: string, ts: number): ReadRow[] =>
  pack
    .book(book)!
    .chapters.flatMap((count, c) =>
      Array.from({ length: count }, (_, v) =>
        row(pack, book, c + 1, v + 1, ts),
      ),
    )
    .filter((r) => !pack.isOmitted(r.book, r.chapter, r.verse));

/** Puts these verses in a browser that has none, or adds them to the ones it has. */
async function holds(
  visit: Visit,
  read: readonly ReadRow[],
  { overHistory = false }: { readonly overHistory?: boolean } = {},
): Promise<void> {
  await visit.goTo("/robots.txt"); // The app's own origin, and nothing running.
  await visit.page.evaluate(
    seedExpression({ read, lessons: [] }, { overHistory }),
  );
}

/** Fails unless the page's Start or Continue has these words and this address. */
async function offers(
  visit: Visit,
  path: string,
  words: string,
  address: string,
): Promise<void> {
  await visit.goTo(path);
  await visit.check(
    `${path} says "${words}" and links to ${address}`,
    `${go}?.textContent === ${JSON.stringify(words)} && ${go}.getAttribute("href") === ${JSON.stringify(address)}`,
  );
}

/** Fails unless Learn's own offer names this verse and links to it. */
async function learnOffers(
  visit: Visit,
  verse: string,
  address: string,
): Promise<void> {
  await visit.goTo("/learn");
  const offer = `document.querySelector('[data-gt="next-verse-offer"]')`;
  await visit.check(
    `/learn offers ${verse} and links to ${address}`,
    `${offer}?.textContent.startsWith(${JSON.stringify(`Next verse to type: ${verse}`)}) && ${offer}.getAttribute("href") === ${JSON.stringify(address)}`,
  );
}

const current = (visit: Visit, verse: number) =>
  visit.check(
    `verse ${verse} is current`,
    `document.querySelector("[data-gt-active-verse]")?.dataset.gtActiveVerse === "${verse}"`,
  );

/** The page in both skins, and each again without its hue. */
async function pictures(visit: Visit, out: string, name: string) {
  const { page, width } = visit;
  for (const skin of ["kraft", "night"]) {
    await wearSkin(visit, skin);
    for (const [look, type] of [
      ["", "none"],
      ["-gray", "achromatopsia"],
    ]) {
      await page.call("Emulation.setEmulatedVisionDeficiency", { type });
      await delay(300);
      await writeFile(
        join(out, `${name}-${skin}${look}-${width}.png`),
        await page.screenshot({ full: true }),
      );
    }
    await page.call("Emulation.setEmulatedVisionDeficiency", { type: "none" });
  }
}

export const nextVerseFlows: readonly Flow[] = [
  {
    id: "next-verse-address",
    address: "/read/john/1?verse=2",
    reach:
      "Type John 1:1 and 1:3 in the King James Version, go back to the Berean Standard Bible, and open Continue's address by itself.",
    can: "Open Continue in a new tab, or keep its address, and be at the verse it names.",
    proof:
      "The front page, Read and John's page all link to /read/john/1?verse=2. The address opens verse 2, and so does the chapter's own; typing it goes on at verse 4, past verse 3. Under /de the link stays there.",
    fresh: true,
    run: async (visit) => {
      await holds(visit, [
        row(Pack.KJV, "john", 1, 1, 1),
        row(Pack.KJV, "john", 1, 3, 2),
      ]);
      const address = "/read/john/1?verse=2";
      for (const path of ["/", "/read", "/read/john"]) {
        await offers(visit, path, "Continue at John 1:2", address);
      }
      await offers(visit, "/de", "Continue at John 1:2", `/de${address}`);
      await visit.goTo("/read/john/1");
      await current(visit, 2);
      await visit.goTo(address);
      await current(visit, 2);
      await visit.startTyping();
      await visit.typeKeys(await visit.keys());
      await current(visit, 4);
      await delay(500);
      await offers(visit, "/", "Continue at John 1:4", "/read/john/1?verse=4");
      await visit.goTo(address); // Kept from before: its verse is typed now.
      await current(visit, 4);
    },
  },
  {
    id: "next-verse-everywhere",
    address: "/, /read, /read/{book}, /read/{book}/{chapter}, /learn",
    reach: "Type John 1:1, then John 5:1, then the whole of Jude.",
    can: "Go on at the same verse from whichever page they are on.",
    proof:
      "The front page, Read, John's page and the finished chapter of Jude all say Continue at John 5:2 and link to it; Learn offers the same verse. With John finished too and Genesis 13:1-10 typed last, the front page and Learn both go to Genesis 13:11.",
    fresh: true,
    run: async (visit) => {
      await holds(visit, [
        row(Pack.BSB, "john", 1, 1, 1),
        row(Pack.BSB, "john", 5, 1, 2),
        ...jude(1, 3),
      ]);
      for (const path of ["/", "/read", "/read/john", "/read/jude/1"]) {
        await offers(
          visit,
          path,
          "Continue at John 5:2",
          "/read/john/5?verse=2",
        );
      }
      await learnOffers(visit, "John 5:2", "/read/john/5?verse=2");
      await holds(
        visit,
        [
          ...whole(Pack.BSB, "john", 4),
          ...Array.from({ length: 10 }, (_, i) =>
            row(Pack.BSB, "genesis", 13, i + 1, 5),
          ),
        ],
        { overHistory: true },
      );
      const address = "/read/genesis/13?verse=11";
      await offers(visit, "/", "Continue at Genesis 13:11", address);
      await learnOffers(visit, "Genesis 13:11", address);
    },
  },
  {
    id: "book-finished-across",
    address: "/read/jude",
    reach:
      "Type Jude 1:1 in the King James Version and the rest of Jude in the Berean Standard Bible, then open Jude.",
    can: "See that the book is finished, why it has no share card, and go on with the challenge.",
    proof:
      "The page says Jude is finished, across translations, that the card is for a book typed in one, and offers Continue at John 1:1. The chapter keeps the count of the translation in use and says where it was typed; so do John's page and John 1, typed in the King James Version alone. Captured in Night and Kraft, each in grayscale too.",
    fresh: true,
    run: async (visit, out) => {
      await holds(visit, [row(Pack.KJV, "jude", 1, 1, 1), ...jude(2, 2)]);
      await offers(
        visit,
        "/read/jude",
        "Continue at John 1:1",
        "/read/john/1?verse=1",
      );
      await visit.sees(
        "Jude is finished, across translations.",
        "The share card is for a book typed in one translation.",
        "25 of 25 verses typed",
      );
      await pictures(visit, out, "book-finished-across");
      await visit.goTo("/read/jude/1");
      await visit.sees(
        "Jude 1 is done.",
        "24 of 25 verses typed in the BSB",
        "Jude 1 is already typed, across translations, and counts toward the whole Bible.",
      );
      await pictures(visit, out, "chapter-finished-across");
      await holds(visit, whole(Pack.KJV, "john", 3), { overHistory: true });
      await visit.goTo("/read/john");
      await visit.sees("Done in KJV");
      await pictures(visit, out, "book-finished-elsewhere");
      await visit.goTo("/read/john/1");
      await visit.sees(
        "0 of 51 verses typed in the BSB",
        "John 1 is already typed in the King James Version (KJV) and counts toward the whole Bible.",
      );
      await pictures(visit, out, "chapter-finished-elsewhere");
      await visit.goTo("/read/jude");
    },
  },
];
