import { execFileSync } from "node:child_process";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import {
  coachSpots,
  type CompactVerse,
  compactVerse,
  expandVerse,
  historyOf,
  keysDbName,
  keysPath,
  keysStoreName,
  leaderboardLimit,
  leaderboardPath,
  type LeaderboardResponse,
  makeTypist,
  recordVerse,
  replay,
  score,
  scorePath,
  spotId,
  spreadMinimum,
  spreadPath,
  type SpreadResponse,
  type Weakness,
} from "@gutentype/engine";
import { TextInput, textInputSettings } from "@keybr/textinput";
import { accountFlows } from "./account-flows.ts";
import { type Browser, type Page } from "./browser.ts";
import { named, syncFlows } from "./challenge-sync.ts";
import { coachFlows } from "./coach-flows.ts";
import { firstPaintFlows } from "./first-paint-flows.ts";
import { frontFlows, pictures } from "./front-flows.ts";
import { keysLineFlows } from "./keys-line-flows.ts";
import { keysSyncFlows } from "./keys-sync-flows.ts";
import { leadCounterFlows } from "./lead-counter.ts";
import { learnEngineFlows } from "./learn-engine-flows.ts";
import { lettersFlows } from "./letters-flows.ts";
import { nextVerseFlows } from "./next-verse-flows.ts";
import { profileAccountFlows } from "./profile-account.ts";
import { profileBibleFlows } from "./profile-bible.ts";
import { profileStreakFlows } from "./profile-streak.ts";
import { readCounterFlows } from "./read-counter-flows.ts";
import { readMiddleFlows } from "./read-middle-flows.ts";
import { scoreFlows } from "./score-flows.ts";
import { makeSeed, seedExpression } from "./seed.ts";
import { signInFlows } from "./sign-in-flows.ts";
import { stripFlows } from "./strip-flows.ts";
import { todayFlows } from "./today-flows.ts";
import { typingFlows } from "./typing-line.ts";
import {
  checkReadLatency,
  currentText,
  keysFor,
  latencyHistorySize,
} from "./typing-speed.ts";
import { yearFlows } from "./year-flows.ts";

/*
 * ISC-93: every address the site served and every state a person could reach before the ink look, as a list that
 * runs. Each flow goes there in a real browser at two widths, checks that it works and takes a picture.
 * `docs/FLOWS.md` is this list as a page to read.
 */

export const widths = [1440, 390] as const;

export type Flow = {
  /** Also the capture's file name: `<id>-<width>.png`. */
  readonly id: string;
  readonly address: string;
  /** How a person gets there. */
  readonly reach: string;
  /** What a person can do there. */
  readonly can: string;
  /** What shows that it works. */
  readonly proof: string;
  /** Captured as the window shows it, not the whole page: the state does not survive a full-page picture. */
  readonly windowOnly?: true;
  /** Leaves the site on purpose with the redesign, so it is not replayed afterwards. */
  readonly leaves?: true;
  /** Starts in a browser with no history at all; otherwise with the seeded one. */
  readonly fresh?: true;
  /** Needs a sign-in token. */
  readonly signsIn?: true;
  /** Gives what is left to check once the picture is taken, for a check that leaves what the picture shows. */
  readonly run: (visit: Visit, out: string) => Promise<Check | void>;
};

type Check = () => Promise<void>;

const byText = (tag: string, text: string) =>
  `[...document.querySelectorAll(${JSON.stringify(tag)})].find((e) => e.textContent.trim() === ${JSON.stringify(text)})`;
const byTitle = (title: string) =>
  `[...document.querySelectorAll("[title], [aria-label]")].find((e) => (e.title || e.ariaLabel).startsWith(${JSON.stringify(title)}))`;
const one = (selector: string) =>
  `document.querySelector(${JSON.stringify(selector)})`;
const pageText = `document.body.innerText`;
const says = (text: string) =>
  `${pageText}.toLowerCase().includes(${JSON.stringify(text.toLowerCase())})`;
const at = (path: string) => `location.pathname === ${JSON.stringify(path)}`;

/** One flow at one width: a page of its own, and the steps the flows share. */
export class Visit {
  constructor(
    readonly page: Page,
    readonly origin: string,
    readonly width: number,
    readonly token: string | null,
    /** Gives one more, for a second browser. */
    readonly newToken: ((email?: string) => Promise<string>) | null = null,
    /** Starts one more browser. */
    readonly launch: Launch | null = null,
  ) {}

  url(path: string): string {
    return new URL(path, this.origin).href;
  }

  async goTo(path: string): Promise<void> {
    await this.page.goTo(this.url(path));
    await delay(700); // Entrance animations and charts.
  }

  /** Fails unless the expression becomes true. */
  async check(what: string, expression: string): Promise<void> {
    await this.page.until(expression, 8000).catch(() => {
      throw new Error(`Not so: ${what}`);
    });
  }

  async sees(...texts: readonly string[]): Promise<void> {
    for (const text of texts) {
      await this.check(`the page says "${text}"`, says(text));
    }
  }

  async pressButton(text: string): Promise<void> {
    await this.page.click(byText("button", text));
  }

  async pressIcon(title: string): Promise<void> {
    await this.page.click(byTitle(title));
  }

  async followLink(text: string): Promise<void> {
    await this.page.click(byText("a", text));
  }

  /** Learn, by its address; on a narrow screen through the nav. */
  async learn(): Promise<void> {
    if (this.width < 640) {
      await this.goTo("/read");
      await this.page.evaluate(`${byText("a", "Learn")}.click()`);
    } else {
      await this.goTo("/learn");
    }
    await this.check("a lesson is on the screen", currentText);
    await delay(700);
  }

  async startTyping(): Promise<void> {
    await this.page.evaluate(`document.querySelector("textarea").focus()`);
    await this.check(
      "the text takes the keys",
      `document.activeElement?.tagName === "TEXTAREA"`,
    );
    await delay(300);
  }

  /** The keys that type the text on the screen. */
  async keys(): Promise<string[]> {
    return keysFor(await this.page.until<string>(currentText));
  }

  async typeKeys(keys: readonly string[], pauseMs = 25): Promise<void> {
    for (const key of keys) {
      await this.page.press(key);
      await delay(pauseMs);
    }
  }

  /** How many letters on the screen are marked as typed right, and as typed after a miss. */
  async letters(): Promise<{ hit: number; miss: number }> {
    return await this.page.evaluate(`(() => {
      const count = (name) => [...document.querySelectorAll('span[style*="--textinput--' + name + '"]')]
        .reduce((sum, e) => sum + [...e.textContent].length, 0);
      return { hit: count("hit"), miss: count("miss") };
    })()`);
  }

  async checkLetters(hit: number, miss: number): Promise<void> {
    const letters = await this.letters();
    if (letters.hit !== hit || letters.miss !== miss) {
      throw new Error(
        `Not so: ${hit} letters right and ${miss} after a miss (${letters.hit} and ${letters.miss})`,
      );
    }
  }

  async status(path: string): Promise<{ status: number; type: string }> {
    const response = await fetch(this.url(path), {
      signal: AbortSignal.timeout(10_000),
      redirect: "manual",
    });
    await response.arrayBuffer();
    return {
      status: response.status,
      type: response.headers.get("content-type") ?? "",
    };
  }

  async answers(path: string, status: number, type = ""): Promise<void> {
    const got = await this.status(path);
    if (got.status !== status || !got.type.startsWith(type)) {
      throw new Error(`Not so: ${path} answers ${status} ${type}`);
    }
  }
}

const verseThree = `document.querySelector("[data-gt-active-verse]")?.dataset.gtActiveVerse === "3"`;
const verseState = (verse: number, state: string) =>
  `document.querySelector('[data-gt-verse="${verse}"]')?.dataset.gtState === "${state}"`;

/** Inspect the records written by the page itself. A missing database never counts as an empty one. */
const captured = (
  dbName: string,
  store: string,
  count: number,
) => `new Promise((resolve,reject) => {
  const open = indexedDB.open(${JSON.stringify(dbName)});
  open.onupgradeneeded = () => open.transaction.abort();
  open.onerror = () => reject(open.error);
  open.onsuccess = () => {
    const db = open.result;
    const get = db.transaction(${JSON.stringify(store)}).objectStore(${JSON.stringify(store)}).getAll();
    get.onsuccess = () => resolve(get.result.length === ${count} && get.result);
    get.onerror = () => reject(get.error);
    db.close();
  };
})`;

/**
 * The made-up scores as HTML, from a process of its own. The signed-in flows run with the server's settings, and with
 * NODE_ENV=production among them Bun cannot load React's server half ("Expected CommonJS module to have a function
 * wrapper").
 */
export function scoreExamples(): string {
  return execFileSync(
    "bun",
    [
      "-e",
      'import { scoreExamples } from "@gutentype/challenge/lib/score/fixtures.tsx"; process.stdout.write(scoreExamples());',
    ],
    {
      cwd: import.meta.dirname,
      encoding: "utf8",
      env: { ...process.env, NODE_ENV: "development" },
      timeout: 30_000,
    },
  );
}

export const flows: readonly Flow[] = [
  ...frontFlows,
  {
    id: "engine-no-model",
    address: "/learn",
    reach:
      "Open Learn signed out. The check runs the engine in this browser with a simulated Read history of each translation.",
    can: "Be told what to work on with the network disconnected.",
    proof:
      "In Chrome the engine names the one planted weak spot and the five words that cost most, in each translation, with no network attempts and no model credential setting in server source.",
    fresh: true,
    run: async (visit, out) => {
      // Check the source that declares and reads settings. Never inspect
      // deployment credentials or the contents of the environment.
      const modelSetting =
        /\b(?:openai|anthropic|gemini|groq|xai|mistral|deepseek|openrouter|cohere|model|llm|ai|azure_openai)[_-]?(?:api[_-]?)?(?:key|token)\b/i;
      for (const pkg of ["keybr-config", "server", "gutentype-server"]) {
        const dir = join(import.meta.dirname, "../..", pkg, "lib");
        for (const name of await readdir(dir, { recursive: true })) {
          if (!/\.tsx?$/.test(name) || name.includes(".test.")) continue;
          if (modelSetting.test(await readFile(join(dir, name), "utf8")))
            throw new Error(`Model setting in ${pkg}/lib/${name}`);
        }
      }
      // Bundle the actual browser modules, including both local packs, so the
      // component check is independent of the Learn screen's current lesson.
      const bundle = (entry: string) => {
        const code = execFileSync(
          "bun",
          [
            "build",
            fileURLToPath(import.meta.resolve(entry)),
            "--target=browser",
            "--format=cjs",
            "--minify",
            "--loader",
            ".svg:text",
          ],
          { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 },
        );
        return `(() => { const module = { exports: {} }; ${code}\nreturn module.exports; })()`;
      };
      const engine = bundle("@gutentype/engine");
      const content = bundle("@gutentype/content/lib/pack.ts");
      const { page } = visit;
      const origin = new URL(visit.origin).origin;
      await page.call("Network.enable");
      let requests = 0;
      let external = 0;
      let control = false;
      const stop = page.listen(({ method, params }) => {
        if (method === "Network.webSocketCreated") {
          requests++;
          external++;
        }
        if (method !== "Network.requestWillBeSent") return;
        const url = new URL(params.request.url);
        // Chrome also reports inline data URLs, including its grayscale filter.
        if (url.protocol === "data:") return;
        if (url.origin !== origin) external++;
        if (url.href === visit.url("/robots.txt")) control = true;
        requests++;
      });
      try {
        await page.call("Emulation.setEmulatedVisionDeficiency", {
          type: "achromatopsia",
        });
        await visit.learn();
        await page.call("Network.setBlockedURLs", { urls: ["*"] });
        control = false;
        const blocked = await page.evaluate(
          'fetch("/robots.txt",{cache:"no-store"}).then(() => false, () => true)',
        );
        if (!blocked || !control)
          throw new Error("Cannot observe blocked requests");
        requests = 0;
        const runs = await page.evaluate(`(async () => {
          const { Pack, loadBook } = ${content};
          const { coachSpots, costlyWords, historyOf, makeTypist } = ${engine};
          const runs = [];
          for (const pack of [Pack.BSB, Pack.KJV]) {
            const { chapters } = await loadBook(pack, "john");
            const verses = chapters.flatMap((texts, c) => texts.flatMap((text, v) =>
              text ? [{ pack: pack.id, book: "john", chapter: c + 1, verse: v + 1, text }] : []));
            const spot = { level: "letter", value: "t" };
            const steady = makeTypist({ seed: 169 });
            const slowed = makeTypist({ seed: 169, weaknesses: [{ spot }] });
            const records = verses.slice(0, 200).map((v, i) =>
              (i < 120 ? steady : slowed).verse(v, v.text, Date.now() - (200 - i) * 120000));
            const history = historyOf([], records, { versesIn: () => 0, textOf: () => null });
            const [found, extra] = coachSpots(history).filter((s) => s.open);
            if (found?.spot.value !== spot.value || found.spot.level !== spot.level || extra)
              throw new Error("Not the planted weak spot alone");
            const words = costlyWords(history.typings.slice(-40), history);
            if (words.length !== 5) throw new Error("Missing costly words");
            runs.push({ pack: pack.id, reason: found.reason, words: words.map((w) => w.word) });
          }
          return runs;
        })()`);
        await delay(500);
        await writeFile(
          join(out, `engine-no-model-${visit.width}.json`),
          JSON.stringify({ runs, requests, external, control }),
        );
        if (requests !== 0 || external !== 0)
          throw new Error(
            `${requests} engine requests, ${external} off-site requests during the flow`,
          );
      } finally {
        stop();
      }
    },
  },
  {
    id: "learn-first-frame",
    address: "/learn",
    reach: "Open the address with scripts off: what the server sends.",
    can: "Read what the site is and follow the links in the page and the footer.",
    proof:
      "The server's own `main` is there with words in it, before any script runs.",
    fresh: true,
    run: async (visit) => {
      await visit.page.call("Emulation.setScriptExecutionDisabled", {
        value: true,
      });
      await visit.goTo("/learn");
      await visit.check(
        "the server wrote the page",
        `(${one('main [data-gt="label"], main[data-gt="page"]')}) != null && ${pageText}.length > 100`,
      );
    },
  },
  {
    id: "chapter-first-frame",
    address: "/read/john/1",
    reach: "Open the address with scripts off.",
    can: "Read the whole chapter without scripts.",
    proof: "The chapter's words are in the server's page.",
    fresh: true,
    run: async (visit) => {
      await visit.page.call("Emulation.setScriptExecutionDisabled", {
        value: true,
      });
      await visit.goTo("/read/john/1");
      await visit.sees("John 1", "In the beginning was the Word");
    },
  },
  {
    id: "learn-new",
    address: "/learn",
    reach:
      "Open the address in a browser that has never been here. At 390 px, through the nav's Learn.",
    can: "Read the one line about the site, press Start typing, see the six starting letters and the keyboard.",
    proof:
      "Start typing puts the keys into the lesson; no tour opens by itself; with no results yet the offer is John 1:1.",
    fresh: true,
    run: async (visit) => {
      await visit.learn();
      await visit.sees(
        "Learn to touch-type",
        "Next verse to type: John 1:1",
        "Letters",
      );
      await visit.pressButton("Start typing");
      await visit.check(
        "Start typing starts",
        `document.activeElement?.tagName === "TEXTAREA"`,
      );
    },
  },
  {
    id: "learn-phone",
    address: "/learn",
    reach: "Open the address on a screen narrower than 640 px.",
    can: "Stay on Learn, with a note that it is made for a real keyboard and a link to Read.",
    proof:
      "The address stays `/learn` at both widths. The note and its link to Read show at 390 px and not at 1440 px.",
    fresh: true,
    run: async (visit) => {
      await visit.goTo("/learn");
      await visit.check("a lesson is on the screen", currentText);
      await visit.check("the address stays", at("/learn"));
      await visit.check(
        "the note shows on a phone only",
        `(${one('[data-gt="phone-note"] a[href="/read"]')}.offsetWidth > 0) === ${visit.width < 640}`,
      );
    },
  },
  {
    id: "learn-typed",
    address: "/learn",
    reach:
      "With thirty lessons behind you, press Start typing and type: eight letters right, one wrong key, then the right one, then four more.",
    can: "Type the lesson. Letters right and letters typed after a miss look different; the keyboard shows the next key. Ten seconds without a key, Escape, or leaving the window starts the lesson over.",
    proof:
      "Twelve letters are marked right and one as typed after a miss. A wrong key leaves the caret where it is.",
    run: async (visit) => {
      await visit.learn();
      await visit.startTyping();
      const keys = await visit.keys();
      await visit.typeKeys(keys.slice(0, 8));
      await visit.typeKeys([keys[8] === "q" ? "z" : "q", ...keys.slice(8, 13)]);
      await visit.checkLetters(12, 1);
    },
  },
  {
    id: "learn-readouts",
    address: "/learn",
    reach: "With thirty lessons behind you, open Learn.",
    can: "Read speed, accuracy and the lesson's score with the change since the last lesson, the Gutentype score, all 26 letters (open, being learned, locked), the letter being worked on, the accuracy streak and the daily goal.",
    proof: "Every one of those rows has its numbers.",
    run: async (visit) => {
      await visit.learn();
      await visit.sees(
        "Words a minute",
        "Accuracy",
        "Lesson score",
        "Gutentype score",
        "Letters",
        "30 lessons",
        "minutes today",
      );
    },
  },
  {
    id: "learn-finished-lesson",
    address: "/learn",
    reach: "Type a lesson to its end.",
    can: "Go straight on: the next lesson appears and the numbers move. A top speed or a top score shows a trophy for a moment.",
    proof:
      "The text changes, the streak counts 31 lessons, and the Top speed trophy appears.",
    run: async (visit) => {
      await visit.learn();
      await visit.startTyping();
      const before = await visit.page.evaluate<string>(currentText);
      await visit.typeKeys(await visit.keys(), 60); // A lesson typed faster than a person can is not counted.
      await visit.sees("31 lessons", "Top speed!");
      await visit.check(
        "a new lesson appears",
        `(${currentText}) !== ${JSON.stringify(before)}`,
      );
    },
  },
  {
    id: "learn-paused",
    address: "/learn",
    reach: "Type three letters, then click beside the lesson.",
    can: "Click the lesson or press Enter to take it up again from its start.",
    proof:
      "The text blurs, a message says how to go on and two hands show on the keyboard; a click on the text takes all that away and no letter is marked.",
    run: async (visit) => {
      const pause = async () => {
        await visit.page.evaluate(`document.activeElement.blur()`);
        await visit.sees("Click or press Enter to activate");
      };
      await visit.learn();
      await visit.startTyping();
      await visit.typeKeys((await visit.keys()).slice(0, 3));
      await pause();
      await visit.page.click(one("div[dir]"));
      await visit.check(
        "the lesson goes on",
        `!${says("Click or press Enter to activate")}`,
      );
      await visit.checkLetters(0, 0);
      await pause();
      await delay(500);
    },
  },
  {
    id: "learn-key-details",
    windowOnly: true,
    address: "/learn",
    reach: "Point at a letter in the row of all letters and wait.",
    can: "See that letter's speed, its history and how soon it will be learned.",
    proof:
      "A popup with the letter's last speed and a chart opens, and closes when the pointer leaves.",
    run: async (visit) => {
      await visit.learn();
      await visit.page.hover(one("[data-code-point]"));
      await visit.check("the popup opens", `${one("canvas")} != null`);
      await delay(600);
    },
  },
  {
    id: "learn-view-compact",
    address: "/learn",
    reach: "Press the Switch layout button once.",
    can: "Type on a bigger line with the numbers above it and no keyboard.",
    proof: "The practice text grows, and the choice survives a reload.",
    run: async (visit) => {
      await visit.learn();
      const size = `parseFloat(getComputedStyle(${one("div[dir]")}).fontSize)`;
      const first = await visit.page.evaluate<number>(size);
      await visit.pressIcon("Switch the current interface layout");
      await delay(500);
      await visit.check(
        "the choice is kept",
        `localStorage.getItem("prefs.practice.view") !== null`,
      );
      await visit.learn();
      await visit.check("the line is bigger", `${size} > ${first}`);
    },
  },
  {
    id: "learn-view-bare",
    address: "/learn",
    reach:
      "Press the Switch layout button twice. A third press comes back to the first view.",
    can: "Type on the biggest line with nothing else around it.",
    proof: "The practice text grows again; three presses come back round.",
    run: async (visit) => {
      await visit.learn();
      const size = `parseFloat(getComputedStyle(${one("div[dir]")}).fontSize)`;
      const first = await visit.page.evaluate<number>(size);
      for (let i = 0; i < 3; i++) {
        await visit.pressIcon("Switch the current interface layout");
        await delay(400);
      }
      await visit.check("three presses come back", `${size} === ${first}`);
      for (let i = 0; i < 2; i++) {
        await visit.pressIcon("Switch the current interface layout");
        await delay(400);
      }
      await visit.check("the line is bigger", `${size} > ${first}`);
    },
  },
  {
    id: "learn-move-and-zoom",
    address: "/learn",
    reach:
      "On a wide window, turn the mouse wheel over the keyboard, then drag it.",
    can: "Make the keyboard, or the text, bigger or smaller and put it anywhere; it stays so until the page is loaded again. Alt + click puts it back.",
    proof:
      "The keyboard is scaled to 1.1 and moved by 60 pixels; Alt + click undoes both.",
    run: async (visit) => {
      const box = `document.querySelector('main svg [data-key]')?.closest('div[style*="scale"]') ?? [...document.querySelectorAll('main div[style*="scale"]')].at(-1)`;
      const look = `(() => { const e = ${box}; return [e.style.transform, e.style.left, e.style.top].join(" "); })()`;
      const mouse = (type: string, x: number, y: number, more = {}) =>
        visit.page.call("Input.dispatchMouseEvent", { type, x, y, ...more });
      await visit.learn();
      if (visit.width < 640) {
        return; // Nothing moves on a screen this narrow.
      }
      const { x, y } = await visit.page.evaluate<{ x: number; y: number }>(
        `(() => { const r = (${box}).getBoundingClientRect(); return { x: r.left + 80, y: r.top + 80 }; })()`,
      );
      for (let i = 0; i < 2; i++) {
        await mouse("mouseWheel", x, y, { deltaX: 0, deltaY: -100 });
        await delay(200);
      }
      await visit.check("the wheel zooms", `${look}.startsWith("scale(1.1)")`);
      await mouse("mousePressed", x, y, { button: "left", clickCount: 1 });
      await delay(100);
      await mouse("mouseMoved", x + 60, y, { button: "left", buttons: 1 });
      await mouse("mouseReleased", x + 60, y, {
        button: "left",
        clickCount: 1,
      });
      await visit.check(
        "the drag moves",
        `${look}.startsWith("scale(1.1) 60px")`,
      );
      for (const type of ["mousePressed", "mouseReleased"]) {
        await mouse(type, x + 60, y, {
          button: "left",
          clickCount: 1,
          modifiers: 1,
        });
        await delay(100);
      }
      await visit.check("it goes back", `${look}.startsWith("scale(1) ")`);
      await mouse("mouseWheel", x, y, { deltaX: 0, deltaY: -100 });
      await delay(300);
    },
  },
  {
    id: "learn-controls",
    address: "/learn",
    reach: "Type a few letters, then press Reset lesson; press Skip lesson.",
    can: "Start the lesson over (also Ctrl + Left Arrow) or take another one (also Ctrl + Right Arrow).",
    proof: "Reset clears the typed letters; skip changes the text.",
    run: async (visit) => {
      await visit.learn();
      await visit.startTyping();
      const text = await visit.page.evaluate<string>(currentText);
      await visit.typeKeys((await visit.keys()).slice(0, 3));
      await visit.checkLetters(3, 0);
      await visit.pressIcon("Reset the current lesson");
      await delay(300);
      await visit.checkLetters(0, 0);
      await visit.pressIcon("Skip the current lesson");
      await visit.check(
        "another lesson",
        `(${currentText}) !== ${JSON.stringify(text)}`,
      );
    },
  },
  {
    id: "learn-tour",
    address: "/learn",
    reach: "Press the guided tour button.",
    can: "Read what each part of the practice screen is, slide by slide.",
    proof: "The first slide opens, and Next goes to another.",
    run: async (visit) => {
      await visit.learn();
      await visit.pressIcon("Show a guided tour");
      await visit.check(
        "the tour opens",
        `${byText("a, button", "Next")} != null`,
      );
      await visit.page.click(byText("a, button", "Next"));
      await visit.check(
        "the next slide",
        `!${says("This is a short tutorial")}`,
      );
      await delay(700);
    },
  },
  {
    id: "practice-settings",
    address: "/learn",
    reach: "Press the Settings button on Learn.",
    can: "Pick guided lessons or your own text, the speed goal, the daily goal, typing help, the typing font, the space mark, the caret's shape and movement, sounds, the keyboard layout and its picture; Reset or Done.",
    proof:
      "The block caret and the bar space mark are kept: after Done and a reload the settings still have them chosen.",
    run: async (visit) => {
      const open = async () => {
        await visit.learn();
        await visit.pressIcon("Change lesson settings");
        await visit.sees("Text appearance", "Cursor shape:", "Whitespace:");
      };
      const choice = (label: string) =>
        `[...document.querySelectorAll("label")].find((e) => e.textContent.trim() === ${JSON.stringify(label)})`;
      await open();
      await visit.page.click(choice("Block cursor"));
      await visit.page.click(choice("Bar whitespace"));
      await visit.pressButton("Done");
      await visit.check("Done comes back to the lesson", currentText);
      await open();
      for (const label of ["Block cursor", "Bar whitespace"]) {
        await visit.check(
          `${label} is still chosen`,
          `${choice(label)}.querySelector("input").checked`,
        );
      }
      await delay(500);
    },
  },
  {
    id: "practice-settings-custom-text",
    address: "/learn",
    reach: "In the practice settings, press Custom text.",
    can: "Paste your own text to type, or take one of the samples.",
    proof: "The sample sentence is the lesson after Done and after a reload.",
    run: async (visit) => {
      await visit.learn();
      await visit.pressIcon("Change lesson settings");
      await visit.sees("Custom text");
      await visit.page.click(
        `[...document.querySelectorAll("span, div, li, button")].find((e) => e.children.length === 0 && e.textContent.trim() === "Custom text")`,
      );
      await visit.check(
        "the text can be changed",
        `${one("main textarea")} != null`,
      );
      const sample = `(${currentText} ?? "").startsWith("the")`;
      await visit.pressButton("Done");
      await visit.check("the sample is the lesson", sample);
      await visit.learn();
      await visit.check("it still is", sample);
      await visit.pressIcon("Change lesson settings");
      await visit.check(
        "the sample can be changed",
        `${one("main textarea")}?.value.startsWith("The quick brown fox")`,
      );
      await delay(400);
    },
  },
  {
    id: "practice-settings-fonts",
    address: "/learn",
    reach: "In the practice settings, open the Font menu.",
    can: "Pick the font the lesson is typed in, each shown in itself.",
    proof:
      "The picked font (Roboto Mono) is the font of the lesson after Done and after a reload.",
    run: async (visit) => {
      const inRoboto = `(getComputedStyle(${one("div[dir]")} ?? document.body).fontFamily.includes("Roboto Mono"))`;
      const items = `[...document.querySelectorAll('[role="menuitem"]')]`;
      const openMenu = async (current: string) => {
        await visit.pressIcon("Change lesson settings");
        await visit.sees("Font:");
        await visit.page.evaluate(
          `[...document.querySelectorAll("span")].find((e) => e.children.length === 0 && e.textContent.trim() === ${JSON.stringify(current)}).click()`,
        );
        await visit.check("the menu opens", `${items}.length > 10`);
      };
      await visit.learn();
      await openMenu("IBM Plex Mono (Medium)");
      // Not a mouse click: the long menu scrolls back to the current font whenever the page redraws.
      await visit.page.evaluate(
        `${items}.find((e) => e.textContent.trim() === "Roboto Mono").click()`,
      );
      await delay(300);
      await visit.pressButton("Done");
      await visit.check("the lesson is in that font", inRoboto);
      await visit.learn();
      await visit.check("it is kept", inRoboto);
      await openMenu("Roboto Mono");
      await delay(400);
    },
  },
  {
    id: "fullscreen",
    windowOnly: true,
    address: "/learn",
    reach: "Press the full-screen button in the nav. It is on every page.",
    can: "Fill the screen with the page's main part; press again to come back.",
    proof:
      "The browser reports a full-screen element, and the button now offers to leave.",
    run: async (visit) => {
      await visit.learn();
      await visit.pressIcon("Enter full-screen mode");
      await visit.check(
        "the page is full screen",
        `document.fullscreenElement != null`,
      );
      await delay(500);
    },
  },
  {
    id: "theme-menu",
    address: "/learn",
    reach: "Press the light and dark button in the nav.",
    can: "Pick one of Keybr's colour themes, or design one.",
    proof: "The menu lists the themes.",
    leaves: true,
    run: async (visit) => {
      await visit.learn();
      await visit.page.click(
        `[...document.querySelectorAll('[data-gt="nav"] button')][0]`,
      );
      await visit.check("the menu opens", `${one('[role="menu"]')} != null`);
      await delay(300);
    },
  },
  {
    id: "site-font-menu",
    address: "/learn",
    reach: "Press the font button in the nav.",
    can: "Pick the font of the whole site.",
    proof: "The menu lists the fonts.",
    leaves: true,
    run: async (visit) => {
      await visit.learn();
      await visit.page.click(
        `[...document.querySelectorAll('[data-gt="nav"] button')][1]`,
      );
      await visit.check("the menu opens", `${one('[role="menu"]')} != null`);
      await delay(300);
    },
  },
  {
    id: "read-index",
    address: "/read",
    reach: "Press Read in the nav.",
    can: "See all 66 books, John first, each with its chapters done, and open one.",
    proof:
      "66 books across Old and New Testament shelves; John leads in the top card with 1 of 21 chapters done, 3 John is done, and the translation is named.",
    run: async (visit) => {
      await visit.goTo("/read");
      await visit.sees(
        "Old Testament",
        "New Testament",
        "John",
        "1 of 21 chapters done",
        "Berean Standard Bible",
      );
      await visit.check(
        "66 books across both shelves, John in the top card",
        `[...document.querySelectorAll("[data-gt-book]")].length === 66 && ${one("[data-gt-book]")}.dataset.gtBook === "genesis" && ${one('.gt-keep a[href^="/read/john/"]')} != null`,
      );
      await visit.check(
        "3 John is done",
        `document.querySelector('[data-gt-book="3-john"] [data-gt-mark="done"]') != null`,
      );
    },
  },
  {
    id: "book",
    address: "/read/john",
    reach: "Press John on the Read page.",
    can: "See the book's speed, accuracy, chapters and verses done; continue; open any chapter.",
    proof:
      "Chapter 1 is done, chapter 5 is 2 of 46 verses, the rest are not started, and the offer is John 5:3, as on Read.",
    run: async (visit) => {
      await visit.goTo("/read/john");
      await visit.sees(
        "Continue at John 5:3",
        "2 of 46 verses",
        "53 of 878 verses typed",
      );
      await visit.check(
        "chapter 1 is done and chapter 2 is not",
        `${one('[data-gt-chapter="1"]')}.dataset.gtDone === "true" && ${one('[data-gt-chapter="2"]')}.dataset.gtDone === "false"`,
      );
    },
  },
  {
    id: "book-not-started",
    address: "/read/ruth",
    reach: "Press a book not typed yet.",
    can: "Start the book.",
    proof: "It offers Start Ruth and shows no speed yet.",
    run: async (visit) => {
      await visit.goTo("/read/ruth");
      await visit.sees("Start Ruth", "0 of 4 chapters done");
    },
  },
  {
    id: "chapter",
    address: "/read/john/5",
    reach:
      "Open a chapter part-way through, and type the start of its next verse with one wrong key.",
    can: "Read the chapter, type the current verse, press any verse's number to type that one, see each finished verse's speed and accuracy.",
    proof:
      "Verses 1 and 2 are typed, 3 is current, 4 is omitted, 5 and on are upcoming; twelve letters of verse 3 are right and one came after a miss.",
    run: async (visit) => {
      await visit.goTo("/read/john/5");
      await visit.check("verse 3 is current", verseThree);
      for (const [verse, state] of [
        [1, "typed"],
        [2, "typed"],
        [4, "omitted"],
        [5, "upcoming"],
      ] as const) {
        await visit.check(
          `verse ${verse} is ${state}`,
          verseState(verse, state),
        );
      }
      await visit.sees("Not in this translation");
      await visit.startTyping();
      const keys = await visit.keys();
      await visit.typeKeys([...keys.slice(0, 8), "#", ...keys.slice(8, 13)]);
      await visit.checkLetters(12, 1);
    },
  },
  {
    id: "chapter-wrong-key",
    address: "/read/john/5",
    reach:
      "Type six letters of the current verse, then press a wrong key and stop.",
    can: "Press the right key and go on.",
    proof:
      "The caret stays on the seventh letter. Before the redesign nothing else on the screen says the key was wrong.",
    run: async (visit) => {
      await visit.goTo("/read/john/5");
      await visit.startTyping();
      const keys = await visit.keys();
      await visit.typeKeys([...keys.slice(0, 6), "#"]);
      await visit.checkLetters(6, 0);
    },
  },
  {
    id: "chapter-resume",
    address: "/read/john/5",
    reach: "Type verse 3 to its end, then reload the page.",
    can: "Pick up at the next verse: the omitted verse 4 is stepped over.",
    proof:
      "Verse 3 is typed with its speed, and verse 5 is current, before and after the reload.",
    run: async (visit) => {
      const resumed = `${one("[data-gt-active-verse]")}?.dataset.gtActiveVerse === "5"`;
      await visit.goTo("/read/john/5");
      await visit.startTyping();
      await visit.typeKeys(await visit.keys());
      await visit.check("verse 5 is next", resumed);
      await delay(500);
      await visit.page.reload();
      await visit.check("verse 5 is still next", resumed);
      await visit.check("verse 3 is kept", verseState(3, "typed"));
      await delay(500);
    },
  },
  {
    id: "chapter-touch",
    address: "/read/john/5",
    reach:
      "On a phone or a tablet, tap the current verse and type it to its end, then tap another verse's number.",
    can: "Type verse after verse with the on-screen keyboard up: one tap is enough for the chapter.",
    proof:
      "The box that takes the keys is the same one all along and never loses them, for a phone closes its keyboard when that box goes away. Each next verse starts with no letter marked.",
    run: async (visit) => {
      const { page } = visit;
      await page.touchScreen({
        width: visit.width,
        height: visit.width < 640 ? 844 : 900,
      });
      await visit.goTo("/read/john/5");
      await visit.check(
        "a finger is the pointer",
        `matchMedia("(pointer: coarse)").matches`,
      );
      await visit.check("verse 3 is current", verseThree);
      const keys = await visit.keys();
      await page.evaluate(`(() => {
        window.gtBox = ${one("[data-gt-active-verse] textarea")};
        window.gtBlurs = 0;
      })()`);
      const invited = says("Tap here to type");
      await visit.check(
        "a narrow screen says where to tap",
        visit.width < 640 ? invited : `!${invited}`,
      );
      // Nothing here focuses the box for the person: the tap has to.
      await page.tap(one("[data-gt-active-verse] div[dir]"));
      await visit.check("a tapped verse stops asking", `!${invited}`);
      const kept = `document.activeElement === window.gtBox && window.gtBox.closest("[data-gt-active-verse]") != null`;
      await visit.check("the tap puts the keys into the verse", kept);
      await page.evaluate(
        `window.gtBox.addEventListener("blur", () => { window.gtBlurs += 1; })`,
      );

      const clean = async (verse: number) => {
        await visit.check(
          `verse ${verse} is current`,
          `${one("[data-gt-active-verse]")}?.dataset.gtActiveVerse === "${verse}"`,
        );
        await visit.check("the box is the same one, with the keys", kept);
        await visit.check("it never lost them", `window.gtBlurs === 0`);
        await visit.check(
          "no wrong key is marked",
          `${one("[data-gt-miss]")} == null`,
        );
        await visit.checkLetters(0, 0);
      };
      // The last letter is missed once, so a mark that stayed behind would show.
      await visit.typeKeys([...keys.slice(0, -1), "#", ...keys.slice(-1)]);
      await clean(5);
      await visit.check("verse 3 is kept", verseState(3, "typed"));
      await visit.typeKeys((await visit.keys()).slice(0, 6));
      await visit.checkLetters(6, 0);
      await page.tap(one('[data-gt-verse="7"] button'));
      await clean(7);
      await visit.typeKeys((await visit.keys()).slice(0, 6));
      await visit.checkLetters(6, 0);
      await delay(500);
    },
  },
  {
    id: "chapter-paused",
    address: "/read/john/5",
    reach: "Type three letters of the current verse, then click beside it.",
    can: "Click the verse or press Enter to go on.",
    proof:
      "The verse says how to go on; a click on it puts the keys back into the verse.",
    run: async (visit) => {
      await visit.goTo("/read/john/5");
      await visit.startTyping();
      await visit.typeKeys((await visit.keys()).slice(0, 3));
      await visit.page.evaluate(`document.activeElement.blur()`);
      await delay(500);
      await visit.page.click(one("div[dir]"));
      await visit.check(
        "the verse takes the keys",
        `document.activeElement?.tagName === "TEXTAREA"`,
      );
      await visit.page.evaluate(`document.activeElement.blur()`);
      await delay(500);
    },
  },
  {
    id: "chapter-pick-verse",
    address: "/read/john/5",
    reach: "Press the number of another verse.",
    can: "Type that verse instead.",
    proof:
      "Verse 10 becomes the current one. Before the redesign the first press often misses: it takes the caret out of the current verse, which grows by a line and moves the page under the pointer.",
    run: async (visit) => {
      await visit.goTo("/read/john/5");
      // The first press only takes the caret out of verse 3 when the page shifts under the pointer.
      const ten = `${one("[data-gt-active-verse]")}?.dataset.gtActiveVerse === "10"`;
      for (let i = 0; i < 2 && !(await visit.page.evaluate(ten)); i++) {
        await visit.page.click(one('[data-gt-verse="10"] button'));
        await delay(700);
      }
      await visit.check(
        "verse 10 is current",
        `${one("[data-gt-active-verse]")}?.dataset.gtActiveVerse === "10"`,
      );
      await delay(500);
    },
  },
  {
    id: "chapter-done",
    address: "/read/john/1",
    reach: "Open a chapter typed to its end.",
    can: "Read it, go to the next chapter, or press a number to type a verse again.",
    proof:
      "It says John 1 is done, every verse carries its numbers, and Next chapter opens John 2.",
    run: async (visit) => {
      await visit.goTo("/read/john/1");
      await visit.sees("John 1 is done.", "51 of 51 verses typed");
      await visit.followLink("Next chapter");
      await visit.check("the next chapter opens", at("/read/john/2"));
      await visit.goTo("/read/john/1");
    },
  },
  {
    id: "book-finished",
    address: "/read/3-john",
    reach: "Open a finished book.",
    can: "See its card, download the card as a picture, copy or read its link.",
    proof:
      "Download the card saves a 1200 by 630 PNG named for the book, the translation and the day (saved beside this capture), and the link is `/share` with the card's eight fields, `pack, book, wpm, acc, date, typed, total, books`, and nothing else.",
    run: async (visit) => {
      await visit.goTo("/read/3-john");
      await visit.sees(
        "The card you can share",
        "3 John",
        "97% accuracy",
        "Download the card",
        "Copy the link",
        "Pick the next book",
      );
      await visit.check(
        "the link carries the card",
        `(() => {
          const { pathname, searchParams } = new URL(${one('[data-gt="share-card"] input')}.value);
          const { pack, book, wpm, acc, date, typed, total, books, ...more } = Object.fromEntries(searchParams);
          return pathname === "/share" && pack === "bsb" && book === "3-john" && /^[1-9]\\d{0,2}$/.test(wpm) &&
            acc === "97" && /^\\d{4}-\\d{2}-\\d{2}$/.test(date) && typed === "67" && total === "31086" &&
            books === "${"0".repeat(42)}1${"0".repeat(20)}900" &&
            Object.keys(more).length === 0 && [...searchParams].length === 8;
        })()`,
      );
    },
  },
  {
    id: "book-finished-chapter",
    address: "/read/3-john/1",
    reach: "Open the last chapter of a finished book.",
    can: "See the same card above the verses.",
    proof: "The card is on the page.",
    run: async (visit) => {
      await visit.goTo("/read/3-john/1");
      await visit.sees("3 John 1 is done.", "The card you can share");
    },
  },
  {
    id: "share",
    address: "/share?pack=bsb&book=john&wpm=52&acc=97&date=2026-12-10",
    reach: "Open the link someone copied from their card.",
    can: "See their card, download it, and start a book.",
    proof:
      "The card shows John, 52 wpm, 97% and the date; `/share.png` with the same fields answers a PNG.",
    fresh: true,
    run: async (visit) => {
      const query = "?pack=bsb&book=john&wpm=52&acc=97&date=2026-12-10";
      await visit.goTo(`/share${query}`);
      await visit.sees("52 wpm", "97% accuracy", "December 10, 2026");
      await visit.answers(`/share.png${query}`, 200, "image/png");
    },
  },
  {
    id: "share-picture",
    address: "/share.png?pack=bsb&book=john&wpm=52&acc=97&date=2026-12-10",
    reach: "What a chat app shows when the link is pasted.",
    can: "Nothing: it is a picture.",
    proof: "A 1200 by 630 PNG.",
    fresh: true,
    run: async (visit) => {
      await visit.goTo(
        "/share.png?pack=bsb&book=john&wpm=52&acc=97&date=2026-12-10",
      );
      await visit.check(
        "the picture is 1200 by 630",
        `document.images[0]?.naturalWidth === 1200 && document.images[0].naturalHeight === 630`,
      );
    },
  },
  {
    id: "typing-test",
    address: "/typing-test",
    reach: "Press Typing Test in the nav and start typing.",
    can: "Type a passage from the chosen translation for a time or a length picked at the top; see time, letters, accuracy and speed as you go; open the settings.",
    proof: "Ten letters are marked right and the counter runs.",
    run: async (visit) => {
      await visit.goTo("/typing-test");
      await visit.startTyping();
      const keys = await visit.keys();
      await visit.typeKeys(keys.slice(0, 10));
      await visit.checkLetters(10, 0);
    },
  },
  {
    id: "typing-test-report",
    address: "/typing-test",
    reach: "Pick 15 seconds, type until the time is up.",
    can: "Read the speed and accuracy and how they compare with others, watch the replay, see the keys and the chart, take the next test.",
    proof: "The report shows a speed, and Next test opens another passage.",
    run: async (visit) => {
      await visit.goTo("/typing-test");
      await visit.page.click(
        `[...document.querySelectorAll("a, button, span")].find((e) => e.textContent.trim() === "15 seconds")`,
      );
      await visit.startTyping();
      const passage = await visit.page.until<string>(currentText);
      const until = Date.now() + 40_000;
      const typing = `${one("textarea")} != null`;
      while (Date.now() < until && (await visit.page.evaluate(typing))) {
        // The letters typed so far come first; a line leaves the screen once it is typed.
        const text = await visit.page.evaluate<string>(
          `[...document.querySelectorAll("div[dir]")].map((e) => e.textContent).join("")`,
        );
        const { hit, miss } = await visit.letters();
        await visit.typeKeys(keysFor(text).slice(hit + miss, hit + miss + 10));
      }
      await visit.check(
        "the report is there",
        `[...document.querySelectorAll("button")].some((e) => /next test/i.test(e.textContent + e.title))`,
      );
      await delay(1000);
      await visit.check(
        "the report shows a speed",
        `[...document.querySelectorAll("li")].some((e) => /^[\\d.,]*[1-9][\\d.,]* wpmSpeed$/.test(e.textContent))`,
      );
      return async () => {
        await visit.pressButton("Next test");
        await visit.check(
          "Next test opens another passage",
          `(${currentText} ?? "") !== "" && ${currentText} !== ${JSON.stringify(passage)}`,
        );
      };
    },
  },
  {
    id: "typing-test-settings",
    address: "/typing-test",
    reach: "Press the settings button on the Typing Test.",
    can: "Pick the text and the typing settings.",
    proof: "The settings have a Text tab and a Typing tab.",
    run: async (visit) => {
      await visit.goTo("/typing-test");
      await visit.page.click(
        `[...document.querySelectorAll("main button")].at(-1)`,
      );
      await visit.sees("Text", "Typing", "Done");
      await delay(400);
    },
  },
  {
    id: "layouts",
    address: "/layouts",
    reach: "Press Layouts in the nav.",
    can: "Compare keyboard layouts by picture and numbers; design one.",
    proof:
      "The layouts are drawn, and Design a custom layout opens the designer.",
    run: async (visit) => {
      await visit.goTo("/layouts");
      await visit.sees("Keyboard Layouts", "Design a custom layout");
      await visit.check(
        "the keyboards are drawn",
        `document.querySelectorAll("main svg").length > 10`,
      );
      await delay(1000);
    },
  },
  {
    id: "layouts-designer",
    address: "/layouts",
    reach: "Press Design a custom layout.",
    can: "Move letters around a keyboard and keep the result.",
    proof: "The designer opens.",
    run: async (visit) => {
      await visit.goTo("/layouts");
      await visit.page.click(
        `[...document.querySelectorAll("button")].find((e) => /design a custom layout/i.test(e.textContent))`,
      );
      await visit.check(
        "the designer opens",
        `![...document.querySelectorAll("button")].some((e) => /design a custom layout/i.test(e.textContent))`,
      );
      await delay(1000);
    },
  },
  {
    id: "profile",
    address: "/profile",
    reach: "Press Profile in the nav, with thirty lessons behind you.",
    can: "Read all-time and today's numbers, streaks, speed, per-letter charts, histograms beside other people's, the calendar; pick letters and smoothing; hide the explanations; download or delete the data.",
    proof: "30 lessons, 46.0 top speed, and at least five charts drawn.",
    run: async (visit) => {
      await visit.goTo("/profile");
      await visit.sees("All time", "Today", "46.0", "Accuracy Streaks");
      await visit.check(
        "the charts are drawn",
        `document.querySelectorAll("canvas").length >= 5`,
      );
      await delay(1500);
    },
  },
  {
    id: "profile-empty",
    address: "/profile",
    reach: "Press Profile in a browser that has never typed.",
    can: "Learn that there is nothing to show yet.",
    proof: "The page opens without an error.",
    fresh: true,
    run: async (visit) => {
      await visit.goTo("/profile");
      await visit.check("the page opens", `${pageText}.length > 50`);
      await delay(1000);
    },
  },
  {
    id: "help",
    address: "/help",
    reach: "Press Help in the nav.",
    can: "Read how Learn, Read and the Typing Test work.",
    proof: "The page says so.",
    fresh: true,
    run: async (visit) => {
      await visit.goTo("/help");
      await visit.sees("Learn teaches touch typing", "Read");
    },
  },
  {
    id: "translations",
    address: "/translations",
    reach: "Press Translations in the footer.",
    can: "Read each translation's licence and source, and switch.",
    proof: "The BSB is in use and the KJV can be picked.",
    fresh: true,
    run: async (visit) => {
      await visit.goTo("/translations");
      await visit.sees("In use", "Use the King James Version");
    },
  },
  {
    id: "translations-kjv",
    address: "/translations",
    reach: "Press Use the King James Version.",
    can: "Type the KJV in Learn, Read and the Typing Test.",
    proof:
      "The KJV is in use, the footer names it, and after a reload John 5:4 is a verse to type. The marks and the chapter's count are each translation's own, so John 5 says 0 of 47 in the KJV after two verses typed in the BSB; where typing goes on, and the whole-Bible count, take the verses typed in either.",
    run: async (visit) => {
      await visit.goTo("/translations");
      await visit.pressButton("Use the King James Version");
      await visit.sees("Use the Berean Standard Bible");
      await visit.goTo("/read/john/5");
      await visit.sees("King James Version (KJV)", "0 of 47 verses typed");
      await visit.check("the KJV has verse 4", verseState(4, "upcoming"));
      await visit.goTo("/translations");
      await visit.sees("Use the Berean Standard Bible");
    },
  },
  {
    id: "chapter-kjv",
    address: "/read/john/5",
    reach: "Switch to the KJV, then open John 5.",
    can: "Type verse 4, which the BSB leaves out.",
    proof:
      "Verse 3 is current, after the two typed in the BSB, and no verse is omitted.",
    run: async (visit) => {
      await visit.goTo("/translations");
      await visit.pressButton("Use the King James Version");
      await visit.sees("Use the Berean Standard Bible");
      await visit.goTo("/read/john/5");
      await visit.sees("King James Version (KJV)");
      await visit.check(
        "verse 3 is current",
        `document.querySelector("[data-gt-active-verse]")?.dataset.gtActiveVerse === "3"`,
      );
      await visit.check(
        "no verse is omitted",
        `document.querySelector('[data-gt-state="omitted"]') == null`,
      );
    },
  },
  {
    id: "public-ranking",
    address: "/leaderboard",
    reach: "Open the leaderboard while signed out.",
    can: "Read listed best scores without sending a name or score.",
    proof:
      "Only name, score and place are public. There is no viewer row. When the spread is available its counts reproduce every listed place.",
    fresh: true,
    run: async (visit) => {
      await visit.goTo("/leaderboard");
      const [board, spread] = await visit.page.evaluate<
        [LeaderboardResponse, SpreadResponse]
      >(`Promise.all(${JSON.stringify([leaderboardPath, spreadPath])}.map(async (path) => {
        const reply = await fetch(path, { credentials: "omit" });
        if (reply.headers.get("Cache-Control") !== "no-store") throw new Error("Cacheable ranking");
        if (path === ${JSON.stringify(spreadPath)} && reply.status === 204 && (await reply.text()) === "") return null;
        if (reply.status !== 200) throw new Error("Ranking unavailable");
        const body = await reply.json();
        if (!body) throw new Error("Missing ranking");
        return body;
      }))`);
      const fields = (row: object) => Object.keys(row).sort().join(",");
      if (
        fields(board) !== "around,top,you" ||
        board.you != null ||
        !Array.isArray(board.around) ||
        board.around.length !== 0 ||
        board.top.length > leaderboardLimit ||
        board.top.some((row) => fields(row) !== "name,place,score" || !row.name)
      ) {
        throw new Error("Unexpected public leaderboard fields");
      }
      if (spread) {
        if (
          fields(spread) !== "bands,ranked" ||
          spread.ranked < spreadMinimum ||
          spread.bands.some((b) => fields(b) !== "count,score") ||
          spread.bands.reduce((sum, b) => sum + b.count, 0) !== spread.ranked
        ) {
          throw new Error("Unexpected public score bands");
        }
        for (const row of board.top) {
          const higher = spread.bands.reduce(
            (n, band) => n + (band.score > row.score ? band.count : 0),
            0,
          );
          if (row.place !== higher + 1) throw new Error("Places disagree");
        }
      }
      await visit.page.call("Emulation.setEmulatedVisionDeficiency", {
        type: "achromatopsia",
      });
    },
  },
  {
    id: "leaderboard-route",
    address: "/leaderboard",
    reach:
      "Press Leaderboard in the top bar of the front page while signed out; on a phone, in the Menu.",
    can: "See the all-time leaderboard without signing in.",
    proof:
      "The server answers at `/leaderboard` and `/de/leaderboard`. The browser shows Leaderboard and Best scores ever.",
    fresh: true,
    run: async (visit, out) => {
      await visit.answers("/leaderboard", 200, "text/html");
      await visit.answers("/de/leaderboard", 200, "text/html");
      await visit.goTo("/");
      if (visit.width < 980) {
        await visit.pressButton("Menu");
        await visit.page.click(`${one("#gt-drawer a[href='/leaderboard']")}`);
      } else {
        for (const width of [1280, visit.width]) {
          await visit.page.resize({ width, height: 800 });
          await visit.check(
            `the bar shows its links at ${width}`,
            `${one(".gt-nav")}?.offsetWidth > 0`,
          );
        }
        await visit.page.click(`${one(".gt-nav a[href='/leaderboard']")}`);
      }
      await visit.check("Leaderboard opened", at("/leaderboard"));
      await visit.check(
        "the browser shows the leaderboard title and all-time heading",
        `${one('[data-gt="band"] h1')}?.textContent === "Leaderboard" &&
          ${one("main h2")}?.textContent === "Best scores ever"`,
      );
      await pictures(visit, out, "leaderboard-route");
    },
  },
  {
    id: "privacy-keystrokes",
    address: "/privacy",
    reach: "Follow Privacy in the footer of the front page.",
    can: "Find out what Read saves and who can see a score.",
    proof:
      "The page explains consent, identifying key timings, repeated verses, mistakes, public names and scores, and what deletion removes.",
    fresh: true,
    run: async (visit, out) => {
      await visit.goTo("/");
      await visit.followLink("Privacy");
      await visit.check("Privacy opened", at("/privacy"));
      // The footer can leave the page scrolled on a phone. Start the full
      // page captures at the top so the sticky menu clears the title.
      await visit.page.evaluate('window.scrollTo({top:0, behavior:"instant"})');
      await visit.sees(
        "Key timing like this can identify a person",
        "If you agreed to an earlier version",
        "even one you have typed before",
        "the time since the previous key",
        "only the first wrong key",
        "that name, your best score and your place are public",
        "Deleting it erases those keystrokes",
      );
      await pictures(visit, out, "privacy-keystrokes");
    },
  },
  {
    id: "privacy",
    address: "/privacy",
    reach: "Press Privacy in the footer.",
    can: "Read what is kept.",
    proof: "The page says so.",
    fresh: true,
    run: async (visit) => {
      await visit.goTo("/privacy");
      await visit.sees("If you never sign in", "Nothing about you is stored");
    },
  },
  {
    id: "donate",
    address: "/donate",
    reach: "Press Donate in the footer.",
    can: "Read that donations are not open yet.",
    proof: "The page says so.",
    fresh: true,
    run: async (visit) => {
      await visit.goTo("/donate");
      await visit.sees("Donations are not open yet");
    },
  },
  {
    id: "account",
    address: "/account",
    reach: "Press Sign in in the nav.",
    can: "Give a birth year to go on to signing in.",
    proof: "It asks for a birth year, and says so when it is not one.",
    fresh: true,
    run: async (visit) => {
      await visit.goTo("/account");
      await visit.pressButton("Continue");
      await visit.sees("Enter the four-digit year you were born.");
    },
  },
  {
    id: "account-doors",
    address: "/account",
    reach: "Give the birth year 1990 and tick I agree.",
    can: "Sign in with Google or with a link by email.",
    proof:
      "Both doors are shut until the consent sentence is ticked, and open after it.",
    fresh: true,
    run: async (visit) => {
      const google = byText("button", "Continue with Google");
      await visit.goTo("/account");
      await visit.page.click(one("main input"));
      await visit.typeKeys([..."1990"]);
      await visit.pressButton("Continue");
      await visit.check("the doors are shut", `${google}.disabled`);
      await visit.page.click(one('input[type="checkbox"]'));
      await visit.check("the doors are open", `!${google}.disabled`);
    },
  },
  {
    id: "account-under-13",
    address: "/account",
    reach: "Give a birth year less than 13 years ago.",
    can: "Keep typing without an account.",
    proof: "It says accounts are for 13 and older and links back to typing.",
    fresh: true,
    run: async (visit) => {
      await visit.goTo("/account");
      await visit.page.click(one("main input"));
      await visit.typeKeys([...String(new Date().getFullYear() - 8)]);
      await visit.pressButton("Continue");
      await visit.sees("Accounts are for people 13 and older", "Keep typing");
    },
  },
  {
    id: "sign-in-confirm",
    address: "/login/{token}",
    reach: "Open the link in the sign-in email.",
    can: "Press Sign in. Opening the link alone signs nobody in.",
    proof: "The page has one button that posts the token back.",
    fresh: true,
    run: async (visit) => {
      await visit.goTo(`/login/${"x".repeat(43)}`);
      await visit.sees("Press the button to finish signing in");
      await visit.check(
        "the button posts",
        `${one("form")}.method === "post" && ${one("form button")} != null`,
      );
    },
  },
  {
    id: "sign-in-used-link",
    address: "/login/{token}",
    reach: "Press Sign in on a link that was already used or is too old.",
    can: "Read why, and start over.",
    proof:
      "The server's error page says the link was used or is more than 15 minutes old. " +
      "The ISC-178 server test in `signin.test.ts` checks that the old link still returns 403 when a stalled save fails after account deletion and sign-in with a replacement link.",
    fresh: true,
    run: async (visit) => {
      await visit.goTo(`/login/${"x".repeat(43)}`);
      await visit.pressButton("Sign in");
      await visit.sees("403", "more than 15 minutes old", "Start over");
    },
  },
  ...signInFlows,
  {
    id: "account-signed-in",
    address: "/account",
    reach: "Press Sign in on a good link.",
    can: "See the address signed in with, sign out, delete the account.",
    proof:
      "It says who is signed in, the nav shows the account's name in place of Sign in, and the seeded reading progress reached the account.",
    signsIn: true,
    run: async (visit) => {
      await visit.goTo(`/login/${visit.token}`);
      await visit.pressButton("Sign in");
      await delay(2000);
      await visit.goTo("/account");
      await visit.sees("Signed in as", "Sign out", "Delete account");
      await delay(1000);
      await visit.check(
        "the progress is kept with the account",
        `fetch("/_/gutentype/read?pack=bsb", { ${named} }).then((r) => r.json()).then(({ rows }) => rows.length === 67)`,
      );
    },
  },
  {
    id: "switched-off",
    address: "/multiplayer",
    reach:
      "Type an address Gutentype switched off: also `/high-scores`, `/privacy-policy`, `/terms-of-service`.",
    can: "Start over from the home page.",
    proof: "All four answer 404 with the server's error page.",
    fresh: true,
    run: async (visit) => {
      await visit.goTo("/multiplayer");
      await visit.sees("404", "Start over");
      for (const path of [
        "/multiplayer",
        "/high-scores",
        "/privacy-policy",
        "/terms-of-service",
      ]) {
        await visit.answers(path, 404, "text/html");
      }
    },
  },
  {
    id: "server-error-page",
    address: "/read/nope",
    reach:
      "Type the address of a book that does not exist. `/read/john/99` is the same.",
    can: "Start over from the home page.",
    proof: "404 with the server's own error page.",
    fresh: true,
    run: async (visit) => {
      await visit.goTo("/read/nope");
      await visit.sees("404", "Not Found", "Start over");
      await visit.answers("/read/nope", 404, "text/html");
      await visit.answers("/read/john/99", 404, "text/html");
    },
  },
  {
    id: "unknown-address",
    address: "/nope",
    reach: "Type an address no page has.",
    can: "Start over from the home page.",
    proof:
      "404 with the server's error page in HTML for a browser, and 404 plain text for bare fetch.",
    fresh: true,
    run: async (visit) => {
      await visit.goTo("/nope");
      await visit.sees("404", "Start over");
      await visit.answers("/nope", 404, "text/plain");
    },
  },
  {
    id: "not-found-in-app",
    address: "/multiplayer",
    reach:
      "Come to a switched-off address inside the running app (the Back button can do it); the server is not asked.",
    can: "Go to typing practice.",
    proof: "It says Page not found.",
    fresh: true,
    run: async (visit) => {
      await visit.goTo("/help");
      await visit.page.evaluate(`history.pushState({}, "", "/multiplayer")`);
      await visit.page.evaluate(
        `window.dispatchEvent(new PopStateEvent("popstate", { state: {} }))`,
      );
      await visit.sees("Page not found.", "Go to typing practice");
    },
  },
  {
    id: "locale",
    address: "/de/read",
    reach: "Put a language in front of an address.",
    can: "Use Keybr's pages in that language; Gutentype's own words stay English.",
    proof:
      "The page opens, the nav's Keybr pages are in German, and its links stay under `/de`.",
    fresh: true,
    run: async (visit) => {
      await visit.goTo("/de/read");
      await visit.check(
        "66 books",
        `document.querySelectorAll("[data-gt-book]").length === 66`,
      );
      await visit.check(
        "links stay in German",
        `${one("[data-gt-book] a")}.getAttribute("href").startsWith("/de/")`,
      );
    },
  },
  ...typingFlows,
  ...syncFlows,
  ...leadCounterFlows,
  ...profileBibleFlows,
  ...profileStreakFlows,
  ...accountFlows,
  ...keysSyncFlows,
  ...keysLineFlows,
  ...coachFlows,
  ...profileAccountFlows,
  ...readCounterFlows,
  ...yearFlows,
  ...lettersFlows,
  ...readMiddleFlows,
  ...stripFlows,
  ...nextVerseFlows,
  ...firstPaintFlows,
  ...todayFlows,
  ...learnEngineFlows,
  ...scoreFlows,
  {
    id: "engine-record-reload",
    address: "/read/john/1",
    fresh: true,
    windowOnly: true,
    reach:
      "Type John 1:1 twice signed out, with corrections, then reload. Use a touch screen at 390 px.",
    can: "Keep both attempts and one verse of progress. Only keyboard typing counts for the score.",
    proof:
      "Both records survive unchanged, the last replays to the saved row, and no keys or score request leaves the page.",
    run: async (visit, out) => {
      const { page, width } = visit;
      const touch = width === 390;
      if (touch) await page.touchScreen({ width, height: 844 });
      await page.call("Network.enable");
      let privateRequests = 0;
      const stop = page.listen(({ method, params }) => {
        if (
          method === "Network.requestWillBeSent" &&
          [keysPath, scorePath].includes(new URL(params.request.url).pathname)
        )
          privateRequests++;
      });
      try {
        await visit.goTo("/read/john/1");
        await visit.startTyping();
        const text = (await visit.keys()).join("");
        const keys = makeTypist({ seed: 148, missRate: 0.06 }).type(text);
        const presses = keys.flatMap(({ expected, wrong }) =>
          wrong == null ? [expected] : [wrong, expected],
        );
        const misses = keys.flatMap(({ wrong }, i) =>
          wrong == null ? [] : [[i, wrong]],
        );
        const saved = (n: number) =>
          page.until<CompactVerse[]>(captured(keysDbName, keysStoreName, n));
        // Try coded keys and plain text on each device. Both attempts must agree.
        await visit.typeKeys(presses, 60); // At 25 ms a key the verse is faster than a person can type and would not count.
        await visit.check("one finished verse", verseState(1, "typed"));
        await saved(1);
        await page.click(one('[data-gt-verse="1"] button'));
        await visit.startTyping();
        for (const text of presses) {
          await page.call("Input.insertText", { text });
          await delay(60);
        }
        const before = await saved(2);
        await page.reload();
        await visit.check(
          "the next verse is active",
          `document.querySelector('[data-gt-active-verse="2"]') != null`,
        );
        const after = await saved(2);
        if (JSON.stringify(before) !== JSON.stringify(after))
          throw new Error("Records changed across reload");
        for (const row of after) {
          if (
            row.pack !== "bsb" ||
            row.book !== "john" ||
            row.chapter !== 1 ||
            row.verse !== 1 ||
            row.touch !== touch ||
            row.keys[0] !== text ||
            misses.length !== 3 ||
            JSON.stringify(row.keys[2]) !== JSON.stringify(misses)
          )
            throw new Error("Incorrect finish, input type or missed keys");
        }
        const [progress] = await page.until<
          { ts: number; speed: number; accuracy: number }[]
        >(captured("gutentype-read-owned", "rows", 1));
        const stats = replay(expandVerse(after[1]));
        if (
          progress.ts !== after[1].finishedAt ||
          stats.speed !== progress.speed ||
          stats.accuracy !== progress.accuracy
        )
          throw new Error("Stored keys do not replay to Read's progress row");
        await visit.sees(
          "Gutentype score",
          touch ? "A score needs a keyboard" : "23 more verses",
        );
        await page.evaluate('window.scrollTo({top:0,behavior:"instant"})');
        await pictures(visit, out, "engine-record-reload");
        if (privateRequests)
          throw new Error("A guest contacted a private engine route");
      } finally {
        stop();
      }
    },
  },
  {
    id: "typing-latency-read",
    address: "/read/john/1",
    fresh: true,
    windowOnly: true,
    reach:
      "Set GUTENTYPE_TYPING_BASELINE to a report made on this machine: the control from typing-speed.ts --save, or the pairs from typing-pairs.ts (docs/TYPING-SPEED.md). The default is typing-speed-before.json in the capture folder.",
    can: `Type across verse boundaries with ${latencyHistorySize} stored keyboard verses and an active score.`,
    proof:
      "After 20 warm-up keys the median and 95th percentile of 200 keys stay within 10% of the slowest baseline. The updated score matches all saved finishes.",
    run: async ({ page, origin }, out) => {
      await checkReadLatency(
        page,
        origin,
        process.env.GUTENTYPE_TYPING_BASELINE ??
          join(out, "typing-speed-before.json"),
      );
      const finished = await page.evaluate<number>(
        `document.querySelectorAll('[data-gt-state="typed"][data-gt-verse]').length`,
      );
      if (!finished) throw new Error("No verse finished in the trace");
      const rows = await page.until<CompactVerse[]>(
        captured(keysDbName, keysStoreName, latencyHistorySize + finished),
      );
      const records = rows.map(expandVerse);
      for (const [i, row] of records.slice(latencyHistorySize).entries()) {
        if (row.touch || row.verse !== i + 1 || replay(row).accuracy !== 1)
          throw new Error("A traced verse was not captured correctly");
      }
      await page.until(
        `Number(document.querySelector('[data-gt="score"]')?.dataset.score) === ${score(records).score}`,
      );
      await page.call("Emulation.setEmulatedVisionDeficiency", {
        type: "achromatopsia",
      });
    },
  },
  {
    id: "engine-replay",
    address: "/read/john/1",
    fresh: true,
    reach: "Type the first verse in Read, correcting three wrong keys.",
    can: "Finish a verse and see its speed and accuracy.",
    proof:
      "Replaying a compact record made from the test input timings gives exactly the speed and accuracy Read saved.",
    run: async (visit) => {
      await visit.goTo("/read/john/1");
      await visit.startTyping();
      const text = (await visit.keys()).join("");
      const keys = makeTypist({ seed: 148, missRate: 0.06 }).type(text);
      const presses = keys.flatMap(({ expected, wrong }) =>
        wrong == null ? [expected] : [wrong, expected],
      );
      // Only the clock comes from the browser. All characters come from the seeded typist.
      await visit.page.evaluate(`(() => {
        const times = window.gtTestTimes = [];
        document.querySelector("textarea").addEventListener("input", function timed(event) {
          times.push(event.timeStamp);
          if (times.length === ${presses.length}) this.removeEventListener("input", timed, true);
        }, true);
      })()`);
      await visit.typeKeys(presses, 60);
      await visit.check("the first verse was finished", verseState(1, "typed"));
      const times = await visit.page.evaluate<number[]>("window.gtTestTimes");
      if (times.length !== presses.length)
        throw new Error("Missing input timing");
      const input = new TextInput(text, textInputSettings);
      const wrong = new Map<number, string>();
      for (const [i, key] of presses.entries()) {
        const pos = input.pos;
        input.appendChar(times[i], key.codePointAt(0)!, 0);
        if (input.pos === pos) wrong.set(pos, key);
      }
      const ref = { pack: "bsb", book: "john", chapter: 1, verse: 1 };
      const row = await visit.page.until<{
        ts: number;
        speed: number;
        accuracy: number;
      }>(`new Promise((resolve,reject) => {
        const request = indexedDB.open("gutentype-read-owned");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const get = db.transaction("rows").objectStore("rows").get([0,"bsb","john",1,1]); // 0: typed signed out.
          get.onsuccess = () => resolve(get.result);
          get.onerror = () => reject(get.error);
          db.close();
        };
      })`);
      const record = recordVerse(
        { ...ref, ts: row.ts },
        false,
        text,
        input.steps,
        wrong,
      );
      const stats = replay(expandVerse(compactVerse(record)));
      if (
        stats.errors !== 3 ||
        stats.speed !== row.speed ||
        stats.accuracy !== row.accuracy
      ) {
        throw new Error("The replay differs from the stored verse");
      }
      await visit.page.call("Emulation.setEmulatedVisionDeficiency", {
        type: "achromatopsia",
      });
    },
  },
  {
    id: "engine-weak-spots",
    address: "/read/john/1",
    fresh: true,
    windowOnly: true,
    reach: "Type the first verse in Read and correct mistakes on Word.",
    can: "Finish the verse and keep typing.",
    proof:
      "Read marks the verse as typed. On simulated repeat readings of that text the engine names nothing while the typing is steady, then only Word once it is slower than it was, closes it when it is back and remembers the closure after a slip.",
    run: async (visit) => {
      await visit.goTo("/read/john/1");
      await visit.startTyping();
      const text = (await visit.keys()).join("");
      const spot = { level: "word", value: "word" } as const;
      const ref = { pack: "bsb", book: "john", chapter: 1, verse: 1 };
      const batch = (offset: number, weaknesses: Weakness[]) => {
        const typist = makeTypist({
          seed: 159,
          jitter: 0,
          missRate: 0,
          weaknesses,
        });
        return Array.from({ length: 32 }, (_, i) =>
          typist.verse(ref, text, (offset + i + 1) * 60_000),
        );
      };
      const steady = [...batch(0, []), ...batch(32, [])];
      const weak = batch(64, [{ spot, slowdown: 2, missRate: 0.5 }]);
      const presses = weak[0].keys.flatMap(({ expected, wrong }) =>
        wrong == null ? [expected] : [wrong, expected],
      );
      await visit.typeKeys(presses, 60);
      await visit.check("the first verse was finished", verseState(1, "typed"));
      // Exercise the detector directly. The timings are the typist's, not
      // the browser driver's, and no test records are put in the store.
      const listed = [...steady, ...weak];
      const fixed = [...listed, ...batch(96, [])];
      const slipped = [...fixed, ...batch(128, [{ spot, missRate: 1 }])];
      const facts = { versesIn: () => 0, textOf: () => null };
      let closedAt: number | null = null;
      for (const rows of [steady, listed, fixed, slipped]) {
        const found = coachSpots(historyOf([], rows, facts));
        const [item] = found;
        // It closes once, inside the window that follows.
        if (rows === fixed) closedAt = item?.closedAt ?? 0;
        if (
          rows === steady
            ? item
            : found.length !== 1 ||
              spotId(item.spot) !== spotId(spot) ||
              item.open !== (rows !== fixed) ||
              item.closedAt !== closedAt ||
              (closedAt != null && closedAt <= listed.at(-1)!.finishedAt)
        ) {
          throw new Error(
            `Unexpected weak spots after ${rows.length} readings`,
          );
        }
      }
      await visit.page.call("Emulation.setEmulatedVisionDeficiency", {
        type: "achromatopsia",
      });
    },
  },
  {
    id: "score-readout",
    address: "/",
    reach:
      "The check puts the shared readout in the band and on the page with made-up scores.",
    can: "Read the current score, the rank of the best score, a signed-out estimate and how to get a first score.",
    proof:
      "All three sizes link only the rank to the leaderboard. The estimate links to sign-in. The words and numbers fit at both widths, in Night, Kraft and grayscale.",
    fresh: true,
    run: async (visit, out) => {
      const examples = scoreExamples();
      await visit.goTo("/");
      await visit.page.evaluate(
        `document.body.innerHTML = ${JSON.stringify(examples)}`,
      );
      await visit.page.evaluate("document.fonts.ready.then(() => true)");
      await visit.sees(
        "Gutentype score",
        "Best 548",
        "Would be 312th of 2,419.",
        "1 more verse",
        "needs a keyboard",
      );
      await visit.check(
        "three linked ranks, one sign-in link, and no clipped readout",
        `(() => {
          const parts = [...document.querySelectorAll('[data-gt="score"]')];
          const links = [...document.querySelectorAll("a")];
          return parts.length === 6 && links.length === 4 &&
            links.slice(0, 3).every(a => a.pathname === "/leaderboard" &&
              a.textContent === "312th of 2,418 people" && a.closest('[data-score="515"]')) &&
            links[3].pathname === "/account" && links[3].textContent === "Sign in to be ranked" &&
            parts.every(part => {
              const letters = document.createRange();
              letters.selectNodeContents(part);
              const box = letters.getBoundingClientRect();
              return box.width > 0 && box.left >= 0 && box.right <= innerWidth;
            });
        })()`,
      );
      await visit.check(
        "the estimated place and the sign-in link each fit on one line",
        `(() => {
          const link = document.querySelector('[data-gt="score"] a[href="/account"]');
          return [link, link.parentNode.firstChild].every(words => {
            const text = document.createRange();
            text.selectNodeContents(words);
            return text.getClientRects().length === 1;
          });
        })()`,
      );
      await pictures(visit, out, "score-readout", false);
    },
  },
];

export type Outcome = {
  readonly flow: Flow;
  readonly width: number;
  readonly error: string | null;
  /** How many pixels the page is wider than the window, so that it scrolls sideways. */
  readonly overflow: number;
};

export type FlowOptions = {
  readonly origin: string;
  readonly out: string;
  /** The flows to run. */
  readonly wanted: readonly Flow[];
  /** Gives a fresh sign-in token. */
  readonly token: ((email?: string) => Promise<string>) | null;
  /** Starts a browser. */
  readonly launch: Launch;
};

/** `profile` is a folder that outlives the browser, for a person who closes it and comes back. */
export type Launch = (
  profile?: string,
) => Promise<Pick<Browser, "newPage" | "close">>;

/**
 * The flows with these ids, or all of them when there are none. Left out are those the redesign removed, after it, and
 * those that need a sign-in, without one; asked for by name they cannot be left out, so that is an error.
 */
export function wantedFlows({
  only,
  after,
  signIn,
}: {
  readonly only: readonly string[];
  readonly after: boolean;
  readonly signIn: boolean;
}): readonly Flow[] {
  const unknown = only.filter((id) => !flows.some((flow) => flow.id === id));
  if (unknown.length > 0) {
    throw new Error(`No such flow: ${unknown.join(", ")}`);
  }
  const asked = flows.filter(
    ({ id }) => only.length === 0 || only.includes(id),
  );
  const gone = asked.filter(({ leaves }) => after && leaves);
  const closed = asked.filter(({ signsIn }) => !signIn && signsIn);
  if (only.length > 0) {
    const names = (list: readonly Flow[]) =>
      list.map(({ id }) => id).join(", ");
    if (gone.length > 0) {
      throw new Error(`The redesign removed ${names(gone)}: nothing to run`);
    }
    if (closed.length > 0) {
      throw new Error(`Pass --sign-in to run ${names(closed)}`);
    }
  }
  return asked.filter((flow) => !gone.includes(flow) && !closed.includes(flow));
}

/**
 * Runs every flow at every width. Whatever goes wrong in one, its setting up included, is that one's own failure; a
 * browser that cannot be started fails all that are left. It gives the outcomes whatever happens.
 */
export async function runFlows(
  { origin, out, wanted, token, launch }: FlowOptions,
  onOutcome: (outcome: Outcome) => void,
): Promise<Outcome[]> {
  const outcomes: Outcome[] = [];
  let browser: Pick<Browser, "newPage" | "close"> | null = null;
  let noBrowser: string | null = null;
  const closeBrowser = async () => {
    await browser?.close().catch(() => {});
    browser = null;
  };
  try {
    for (const flow of wanted) {
      for (const width of widths) {
        const height = width < 640 ? 844 : 900;
        const faults: string[] = [];
        let overflow = 0;
        let page: Page | null = null;
        if (noBrowser == null) {
          try {
            browser ??= await launch();
          } catch (err) {
            noBrowser = `The browser did not start: ${message(err)}`;
          }
        }
        if (noBrowser != null) {
          faults.push(noBrowser);
        } else {
          try {
            page = await browser!.newPage({ width, height });
          } catch (err) {
            faults.push(message(err));
          }
        }
        if (page != null) {
          overflow = await runFlow(
            page,
            flow,
            width,
            origin,
            out,
            token,
            launch,
            faults,
          );
          try {
            await page.close();
          } catch {
            page = null;
          }
        }
        const outcome = {
          flow,
          width,
          error: faults.join("; ") || null,
          overflow,
        };
        outcomes.push(outcome);
        onOutcome(outcome);
        if (page == null) {
          // It cannot open a page, or close one: the next flow gets another.
          await closeBrowser();
        }
      }
    }
  } finally {
    await closeBrowser();
  }
  return outcomes;
}

const message = (err: unknown) =>
  String((err as Error | undefined)?.message ?? err);

/** Runs one flow in a new page, adds what goes wrong to the faults, and gives the page's overflow. */
async function runFlow(
  page: Page,
  flow: Flow,
  width: number,
  origin: string,
  out: string,
  token: ((email?: string) => Promise<string>) | null,
  launch: Launch,
  faults: string[],
): Promise<number> {
  let more: Check | void = undefined;
  let overflow = 0;
  try {
    if (!flow.fresh) {
      await page.goTo(new URL("/robots.txt", origin).href); // The app's own origin, and nothing running.
      await page.evaluate(seedExpression(makeSeed(Date.now())));
    }
    if (flow.signsIn && token == null) {
      throw new Error("This flow needs a sign-in token");
    }
    const visit = new Visit(
      page,
      origin,
      width,
      flow.signsIn && token != null ? await token() : null,
      token,
      launch,
    );
    more = await flow.run(visit, out);
    if (flow.id === "book-finished") {
      await download(page, join(out, `${flow.id}-${width}-download.png`));
    }
  } catch (err) {
    faults.push(message(err));
  }
  // However that went, the picture shows where it got to.
  try {
    await writeFile(
      join(out, `${flow.id}-${width}.png`),
      await page.screenshot({ full: !flow.windowOnly }),
    );
    overflow = await page.evaluate<number>(
      `document.documentElement.scrollWidth - document.documentElement.clientWidth`,
    );
  } catch (err) {
    faults.push(message(err));
  }
  try {
    await more?.();
  } catch (err) {
    faults.push(message(err));
  }
  return overflow;
}

/** Presses Download the card on the finished-book card and keeps the file it saves. */
async function download(page: Page, file: string): Promise<void> {
  const folder = await mkdtemp(join(tmpdir(), "gutentype-download-"));
  try {
    await page.connection.call("Browser.setDownloadBehavior", {
      behavior: "allow",
      browserContextId: page.browserContextId,
      downloadPath: folder,
    });
    await page.click(byText("button", "Download the card"));
    for (let i = 0; i < 100; i++) {
      const name = (await readdir(folder)).find((item) =>
        /^gutentype-3-john-bsb-\d{4}-\d\d-\d\d\.png$/.test(item),
      );
      if (name != null) {
        const png = await readFile(join(folder, name));
        // A PNG's width and height are the first two numbers of its header.
        if (png.readUInt32BE(16) !== 1200 || png.readUInt32BE(20) !== 630) {
          throw new Error("Not so: the download is 1200 by 630");
        }
        await writeFile(file, png);
        return;
      }
      await delay(100);
    }
    throw new Error("Not so: the download saves a picture");
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
