import { setTimeout as delay } from "node:timers/promises";
import { type Flow, type Visit } from "./flows.ts";
import { pictures } from "./front-flows.ts";

/*
 * No number is shown that is not known yet, in a real browser: a person who comes back signed in, on a browser that
 * holds none of their verses, while the account is slow to answer or does not (ISC-99).
 */

/** The pages that show how much of the Bible is typed; the server knows the numbers of the first three. */
const pages = [
  { name: "front", path: "/", served: true },
  { name: "read", path: "/read", served: true },
  { name: "book", path: "/read/john", served: true },
  { name: "profile", path: "/profile", served: false },
] as const;

/** Keeps every text the page's numbers ever had, from its first moment: what a person would see flash by. */
const keepWhatWasSaid = `(() => {
  const said = (window.gtSaid = new Set());
  const look = () => {
    for (const e of document.querySelectorAll('[data-gt="bible-counter"], .gt-bible, .gt-go, .gt-band__stats, [data-gt="by-book"], [data-gt-testament] .gt-label')) {
      if (e.checkVisibility({ visibilityProperty: true })) said.add(e.innerText.replace(/\\s+/g, " ").trim());
    }
    requestAnimationFrame(look);
  };
  look();
})()`;

const appIsHere = `document.querySelector('[data-gt="nav"], .gt-menu-btn') != null && document.querySelector('main[data-gt="page"]') == null`;

/** The account's answers: held back, refused, or let through. */
class Account {
  #state: "held" | "refused" | "open" = "open";
  readonly #held: string[] = [];
  readonly #visit: Visit;

  constructor(visit: Visit) {
    this.#visit = visit;
  }

  async stand(): Promise<() => Promise<void>> {
    const { page } = this.#visit;
    const stop = page.listen(({ method, params }) => {
      if (method === "Fetch.requestPaused") {
        if (params.request.method === "GET" && this.#state === "held") {
          this.#held.push(params.requestId);
        } else {
          void this.#answer(params.requestId, params.request.method);
        }
      }
    });
    await page.call("Fetch.enable", {
      patterns: [{ urlPattern: "*/_/gutentype/read?*" }],
    });
    return async () => {
      await page.call("Fetch.disable");
      stop();
    };
  }

  async #answer(requestId: string, method: string): Promise<void> {
    const { page } = this.#visit;
    // A page that was left behind takes its requests with it.
    await (
      this.#state === "refused" && method === "GET"
        ? page.call("Fetch.fulfillRequest", { requestId, responseCode: 503 })
        : page.call("Fetch.continueRequest", { requestId })
    ).catch(() => {});
  }

  async turn(state: "held" | "refused" | "open"): Promise<void> {
    this.#state = state;
    if (state !== "held") {
      for (const requestId of this.#held.splice(0)) {
        await this.#answer(requestId, "GET");
      }
    }
  }
}

/** Signs in, sends the seeded 67 verses to the account, and empties this browser of them. */
async function comeBack(visit: Visit): Promise<void> {
  const { page } = visit;
  await visit.goTo(`/login/${visit.token}`);
  await visit.pressButton("Sign in");
  await delay(2000); // The page changes: nothing can be asked of it before it has.
  await visit.sees("Signed in as");
  await visit.goTo("/");
  await visit.check(
    "the progress is kept with the account",
    `fetch("/_/gutentype/read?pack=bsb").then((r) => r.json()).then(({ rows }) => rows.length === 67)`,
  );
  await page.call("Page.addScriptToEvaluateOnNewDocument", {
    source: keepWhatWasSaid,
  });
}

/** Another browser of the same person: signed in, with no verse of theirs. */
async function forget(visit: Visit): Promise<void> {
  await visit.goTo("/robots.txt");
  await visit.page.evaluate(`new Promise((resolve, reject) => {
    const request = indexedDB.open("gutentype-read", 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const { result: db } = request;
      const tx = db.transaction("rows", "readwrite");
      tx.objectStore("rows").clear();
      tx.oncomplete = () => { db.close(); resolve(true); };
    };
  })`);
}

const known = `[...document.querySelectorAll('[data-gt="bible-counter"], [data-gt="bible-standing"]')].some((e) => e.dataset.typed === "67")`;

/** Everything said so far is their own number, or no number: they have typed in the New Testament, and in John. */
async function saidNothingFalse(visit: Visit): Promise<void> {
  const said = await visit.page.evaluate<string[]>("[...window.gtSaid]");
  const wrong = said.filter((text) =>
    /\b(?<!,)0 of (31,086|7,941|878)|verses to type|Start at/i.test(text),
  );
  if (said.length === 0 || wrong.length > 0) {
    throw new Error(
      `Not so: no number was shown that is not theirs (${wrong.join(" | ") || "nothing was read"})`,
    );
  }
}

export const firstPaintFlows: readonly Flow[] = [
  {
    id: "progress-signed-out",
    address: "/, /read, /read/john, /profile",
    reach:
      "Come back signed out, with 67 verses typed in this browser: with the app's scripts not here, then on a slow network, then with scripts off.",
    can: "Read that the verses are being counted, then their own number; never that nothing is typed.",
    proof:
      'Without the app the front page, Read and the book page show dashed outlines and "All books", and no number, no Start and no mark. On a slow network every page ends at 67 and never says the size of the Bible as something to start, 0 of it, or Start at John 1:1.',
    run: async (visit, out) => {
      const { page } = visit;
      await page.call("Page.addScriptToEvaluateOnNewDocument", {
        source: keepWhatWasSaid,
      });
      await page.call("Network.enable");
      await page.call("Network.setCacheDisabled", { cacheDisabled: true });
      const waits = `document.querySelector('[data-state="wait"]') != null &&
        document.querySelector("[data-gt-mark], .gt-spine [data-sym]") == null &&
        !/Start at|Continue at|\\b0 of/i.test(document.body.innerText)`;
      for (const { name, path, served } of pages) {
        await page.call("Network.setBlockedURLs", { urls: ["*.js"] });
        await visit.goTo(path);
        if (served) {
          await visit.check(`the server's ${path} waits`, waits);
          await delay(500); // The words come after a moment.
          await pictures(visit, out, `progress-signed-out-${name}`, false);
        }
        await page.call("Network.setBlockedURLs", { urls: [] });
        await page.call("Network.emulateNetworkConditions", {
          offline: false,
          latency: 300,
          downloadThroughput: 400_000,
          uploadThroughput: 400_000,
        });
        await visit.goTo(path);
        await page.until(known, 30_000);
        await saidNothingFalse(visit);
        await page.call("Network.emulateNetworkConditions", {
          offline: false,
          latency: 0,
          downloadThroughput: -1,
          uploadThroughput: -1,
        });
        await page.call("Emulation.setScriptExecutionDisabled", {
          value: true,
        });
        await page.goTo(visit.url(path));
        if (served) await visit.check(`${path} without scripts`, waits);
        await page.call("Emulation.setScriptExecutionDisabled", {
          value: false,
        });
      }
    },
  },
  {
    id: "progress-slow",
    address: "/, /read, /read/john, /profile",
    reach:
      "Come back signed in, with 67 verses kept with the account and none in this browser, while the account takes its time.",
    can: "Read their own numbers, or that the verses are being counted; never zero.",
    proof:
      'The front page, Read and the book page keep the server\'s 67 the whole time. Profile says "Counting verses" with no number. Once the account answers, every page says 67. No page ever said 0, the size of the Bible as something to start, or Start.',
    signsIn: true,
    run: async (visit, out) => {
      await comeBack(visit);
      const account = new Account(visit);
      const leave = await account.stand();
      try {
        for (const { name, path, served } of pages) {
          await account.turn("held");
          await forget(visit);
          await visit.goTo(path);
          await visit.check("the app is here", appIsHere);
          await delay(700);
          await visit.check(
            served ? `${path} keeps the server's 67` : `${path} waits`,
            served
              ? known
              : `!${known} && document.body.innerText.includes("Counting verses")`,
          );
          await saidNothingFalse(visit);
          await pictures(visit, out, `progress-slow-${name}`);
          await account.turn("open");
          await visit.check(
            `${path} says 67 once the account answered`,
            `${known} && document.querySelector(".gt-wait, [data-state=wait], .gt-go--pending") == null`,
          );
          await saidNothingFalse(visit);
        }
      } finally {
        await leave();
      }
    },
  },
  {
    id: "progress-failed",
    address: "/, /read, /read/john, /profile",
    reach: "The same, while the account cannot be read.",
    can: "Read that the progress could not be loaded, and press Try again.",
    proof:
      "Every page says that the progress could not be loaded. The front page, Read and the book page still show the server's 67; Profile shows no number. Try again brings 67 on each.",
    signsIn: true,
    run: async (visit, out) => {
      await comeBack(visit);
      const account = new Account(visit);
      const leave = await account.stand();
      try {
        for (const { name, path, served } of pages) {
          await account.turn("refused");
          await forget(visit);
          await visit.goTo(path);
          await visit.sees(
            served
              ? "Your latest progress could not be loaded."
              : "Your progress could not be loaded.",
          );
          await visit.check(
            served ? `${path} keeps the server's 67` : `${path} has no number`,
            served ? known : `!${known}`,
          );
          await saidNothingFalse(visit);
          await pictures(visit, out, `progress-failed-${name}`);
          await account.turn("open");
          await visit.pressButton("Try again");
          await visit.check(
            `${path} says 67 after Try again`,
            `${known} && document.querySelector('[data-gt="progress-failed"], .gt-wait') == null`,
          );
          await saidNothingFalse(visit);
        }
      } finally {
        await leave();
      }
    },
  },
  {
    id: "chapter-failed",
    address: "/read/john/1, /read/john/5",
    reach:
      "Come back signed in, with John 1 and John 5:1-2 kept with the account and none in this browser, and open a chapter while the account cannot be read.",
    can: "Read that the progress could not be loaded, press Try again, or pick a verse and type it.",
    proof:
      "John 1 opens no verse and does not say that it is done; John 5 opens no verse either. Both say that the progress could not be loaded. Try again says that John 1 is done, and opens John 5:3.",
    signsIn: true,
    run: async (visit, out) => {
      await comeBack(visit);
      const account = new Account(visit);
      const leave = await account.stand();
      const active = `document.querySelector("[data-gt-active-verse]")?.dataset.gtActiveVerse`;
      const done = `document.body.innerText.includes("John 1 is done.")`;
      try {
        for (const [chapter, right] of [
          [1, `${active} == null && ${done}`],
          [5, `${active} === "3"`],
        ] as const) {
          await account.turn("refused");
          await forget(visit);
          await visit.goTo(`/read/john/${chapter}`);
          await visit.sees(
            "Your progress could not be loaded.",
            "Not loaded",
            "Press a verse’s number to type it now.",
          );
          await visit.check(
            "no verse is taken for the next one",
            `${active} == null && !${done}`,
          );
          await pictures(visit, out, `chapter-failed-${chapter}`);
          await account.turn("open");
          await visit.pressButton("Try again");
          await visit.check(`John ${chapter} goes on where it should`, right);
          await visit.check(
            "nothing says that it failed",
            `document.querySelector('[data-gt="progress-failed"]') == null`,
          );
        }
      } finally {
        await leave();
      }
    },
  },
];
