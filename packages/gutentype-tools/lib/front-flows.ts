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
export async function pictures(
  visit: Visit,
  out: string,
  name: string,
  /** False on the server's page, which has no switch yet. */
  bySwitch = true,
) {
  const { page, width } = visit;
  const picture = async (look: string) =>
    writeFile(
      join(out, `${name}-${look}-${width}.png`),
      await page.screenshot({ full: true }),
    );
  for (const skin of ["kraft", "night"]) {
    if (bySwitch) {
      await wearSkin(visit, skin);
    } else {
      await page.evaluate(`document.documentElement.dataset.color = "${skin}"`);
    }
    await delay(300);
    await picture(skin);
    await page.call("Emulation.setEmulatedVisionDeficiency", {
      type: "achromatopsia",
    });
    await picture(`${skin}-gray`);
    await page.call("Emulation.setEmulatedVisionDeficiency", { type: "none" });
  }
}

/** Where the parts of the front page stand, to the pixel: what a person would see jump. */
const places = `Object.fromEntries(
  [
    ["heading", "h1"],
    ["number", ".gt-bible__n b"],
    ["counts", ".gt-bible__parts"],
    ["button", ".gt-go"],
    ...[...document.querySelectorAll("[data-gt-book]")].map(({ dataset: { gtBook } }) =>
      [gtBook, '[data-gt-book="' + gtBook + '"]']),
  ].flatMap(([name, selector]) => {
    const part = document.querySelector(selector);
    if (part == null) return [];
    const { x, y, width, height } = part.getBoundingClientRect();
    // The number and the counts are text: how wide they are is what they say.
    const box = name === "number" || name === "counts" ? [x, y, height] : [x, y, width, height];
    return [[name, box.map(Math.round).join(" ")]];
  })
)`;

type Places = Readonly<Record<string, string>>;

const appIsHere = `document.querySelector('[data-gt="home"]') != null`;

/**
 * Keeps every place the parts stand in, from the server's page on: at every frame, and at every change of the page, for
 * any of them can be painted. Frames alone miss a page that is gone for less than one.
 */
const watchPlaces = `(() => {
  const seen = (window.gtPlaces = []);
  const look = () => {
    if (document.readyState !== "loading") {
      const now = { app: ${appIsHere}, places: ${places} };
      if (JSON.stringify(seen.at(-1)) !== JSON.stringify(now)) seen.push(now);
    }
  };
  const frame = () => {
    look();
    requestAnimationFrame(frame);
  };
  frame();
  new MutationObserver(look).observe(document, { childList: true, subtree: true });
})()`;

/** What stood somewhere else than before in any of the frames, was gone, or was not there before. */
export function whatMoved(
  before: Places,
  frames: readonly Places[],
): readonly string[] {
  const moved = new Map<string, string>();
  for (const frame of frames) {
    for (const name of new Set([
      ...Object.keys(before),
      ...Object.keys(frame),
    ])) {
      if (frame[name] !== before[name] && !moved.has(name)) {
        moved.set(
          name,
          `${name} from ${before[name] ?? "nowhere"} to ${frame[name] ?? "nowhere"}`,
        );
      }
    }
  }
  return [...moved.values()];
}

/** Opens the front page as the server sends it, with the app's scripts not here yet. */
async function serverFront(
  visit: Visit,
  out: string,
  name: string,
): Promise<Places> {
  const { page, width } = visit;
  await page.call("Network.enable");
  await page.call("Network.setBlockedURLs", { urls: ["*.js"] });
  try {
    await visit.goTo("/");
  } finally {
    await page.call("Network.setBlockedURLs", { urls: [] });
  }
  await visit.check(
    "this is the server's page",
    `document.querySelector('[data-gt="home"]') == null`,
  );
  await writeFile(
    join(out, `${name}-${width}.png`),
    await page.screenshot({ full: false }),
  );
  return await page.evaluate(places);
}

/** Opens the front page and fails if, while the app starts in it, a part ever stands anywhere else than before. */
async function appTakesOver(visit: Visit, before: Places): Promise<void> {
  const { page } = visit;
  const { identifier } = await page.call(
    "Page.addScriptToEvaluateOnNewDocument",
    { source: watchPlaces },
  );
  const latency = (ms: number) =>
    page.call("Network.emulateNetworkConditions", {
      offline: false,
      latency: ms,
      downloadThroughput: -1,
      uploadThroughput: -1,
    });
  // The server's page is on the screen for a while before the app is. Scripts the browser has kept would not wait.
  await page.call("Network.setCacheDisabled", { cacheDisabled: true });
  await latency(300);
  try {
    await visit.goTo("/");
    await visit.check("the verses are counted", `${continueLink} != null`);
    await delay(500);
  } finally {
    await latency(0);
    await page.call("Network.setCacheDisabled", { cacheDisabled: false });
    await page.call("Page.removeScriptToEvaluateOnNewDocument", { identifier });
  }
  const seen =
    await page.evaluate<{ app: boolean; places: Places }[]>("window.gtPlaces");
  if (seen[0]?.app !== false || seen.at(-1)?.app !== true) {
    throw new Error("Not so: the app was seen taking over the server's page");
  }
  const moved = whatMoved(
    before,
    seen.map(({ places }) => places),
  );
  if (moved.length > 0) {
    throw new Error(
      `Not so: nothing moves when the app takes over (${moved.length}: ${moved.slice(0, 3).join("; ")})`,
    );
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
    id: "front-first-paint",
    address: "/",
    reach:
      "Open the address signed out, before the app is here; then with it. First with nothing typed, then with forty days of typing in this browser.",
    can: "Look at the page from the first moment, and see nothing jump and no number that is not theirs.",
    proof:
      'On the server\'s page no number, translation or mark is shown: the line under it says "Counting verses", the books have a dashed outline, and the button says "All books". The heading, the number, the counts, the button and all 66 books stand on the same pixels when the app takes over; on a phone, for a person with nothing typed only, whose words take a line more.',
    fresh: true,
    run: async (visit, out) => {
      const before = await serverFront(visit, out, "front-first-paint-server");
      const waits = `[".gt-bible__n", ".gt-front__pack"].every((e) =>
          getComputedStyle(document.querySelector(e)).visibility === "hidden") &&
        document.querySelectorAll('.gt-spine[data-state="wait"]').length === 66 &&
        document.querySelector(".gt-go").textContent === "All books"`;
      await visit.check(
        "no number, no translation and no mark is claimed",
        waits,
      );
      await visit.sees("Counting verses");
      await writeFile(
        join(out, `front-first-paint-waiting-${visit.width}.png`),
        await visit.page.screenshot({ full: false }),
      );
      await appTakesOver(visit, before);
      await visit.check("Start is offered", goes("Start at John 1:1"));

      await frontOf(visit, fortyDaysRows());
      const back = await serverFront(
        visit,
        out,
        "front-first-paint-server-forty-days",
      );
      await visit.check("the same is said to everyone", waits);
      if (visit.width >= 640) {
        await appTakesOver(visit, back);
      } else {
        await visit.goTo("/");
      }
      await visit.check("1,872 verses are counted", typedVerses(1872));
    },
  },
  {
    id: "front-signed-in",
    address: "/",
    reach:
      "Sign in with 67 verses typed, the last one John 5:2, and open the front page before the app is here; then with it.",
    can: "Read their own count and go on from the first moment.",
    proof:
      "The server's page says 67 of 31,086 verses typed and Continue at John 5:3, a link to John 5. The app says the same, and nothing moves when it takes over.",
    signsIn: true,
    run: async (visit, out) => {
      await visit.goTo(`/login/${visit.token}`);
      await visit.pressButton("Sign in");
      await delay(2000); // The page changes: nothing can be asked of it before it has.
      await visit.sees("Signed in as");
      await visit.goTo("/");
      await visit.check(
        "the progress is kept with the account",
        `fetch("/_/gutentype/read?pack=bsb").then((r) => r.json()).then(({ rows }) => rows.length === 67)`,
      );
      const before = await serverFront(visit, out, "front-signed-in-server");
      await visit.check(
        "the server's page counts the account's verses",
        `document.querySelector(".gt-bible__n").textContent === "67 of 31,086 verses typed"`,
      );
      await visit.check(
        "and its button goes on",
        `(() => {
          const { textContent, pathname } = document.querySelector("a.gt-go");
          return textContent === "Continue at John 5:3" && pathname === "/read/john/5";
        })()`,
      );
      await visit.check(
        "nothing waits",
        `getComputedStyle(document.querySelector("a.gt-go")).animationName === "none"`,
      );
      await appTakesOver(visit, before);
      await visit.check("67 verses are counted", typedVerses(67));
      await visit.check("Continue", goes("Continue at John 5:3"));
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
