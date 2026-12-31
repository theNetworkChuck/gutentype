import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { drillPath, GutentypePaths, learnRowPath } from "@gutentype/content";
import {
  drillsDbName,
  drillsStoreName,
  keysDbName,
  keysStoreName,
} from "@gutentype/engine";
import { deleteAccount, removeOldAccount, signIn } from "./challenge-sync.ts";
import {
  drillLeftLacks,
  drillResultLacks,
  lacksNothing,
} from "./coach-checks.ts";
import {
  idbCountExpression,
  readOwnedDbName,
  readOwnedStoreName,
  seedBrowser,
} from "./coach-flows.ts";
import { type Visit } from "./flows.ts";
import { pictures } from "./front-flows.ts";
import { coachSeed } from "./seed.ts";
import { currentText, keysFor } from "./typing-speed.ts";

/*
 * ISC-199 and ISC-201: a drill's result, and whose it is. One browser goes from signed out to an account, to a second
 * account, and back to the first, which is then deleted.
 */

const wordsDrill = drillPath({
  kind: "words",
  pack: "bsb",
  book: "acts",
  chapter: 13,
});

const result = `document.querySelector('[data-gt="drill-result"]')`;
const resultText = `(${result}?.innerText.replace(/\\s+/g, " ").trim() ?? "")`;
const hits = `document.querySelectorAll('span[style*="--textinput--hit"], span[style*="--textinput--miss"]').length`;

/** Types so many phrases of a drill of words, or all that are left, each until the page has taken it. */
async function typePhrases(visit: Visit, most = Infinity): Promise<number> {
  const { page } = visit;
  await visit.keys(); // Waits for the first one.
  await visit.startTyping();
  let typed = 0;
  while (typed < most && !(await page.evaluate<boolean>(`${result} != null`))) {
    if (typed > 60) throw new Error("Not so: a drill typed clean ends");
    await visit.typeKeys(keysFor(await page.until<string>(currentText)));
    typed += 1;
    await page.until(
      `${result} != null || (${currentText} != null && ${hits} === 0)`,
    );
  }
  return typed;
}

/** Every drill kept in this browser, whoever's it is, as its rows are. */
type DrillRow = { readonly owner: string | number; readonly id: string };

const inDrills = (mode: "readonly" | "readwrite", use: string) =>
  `new Promise((resolve, reject) => {
    const open = indexedDB.open(${JSON.stringify(drillsDbName)});
    open.onupgradeneeded = () => open.transaction.abort();
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(${JSON.stringify(drillsStoreName)}, "${mode}");
      const all = (${use})(tx.objectStore(${JSON.stringify(drillsStoreName)}));
      tx.oncomplete = () => { db.close(); resolve(all?.result ?? []); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  })`;

const allDrills = inDrills("readonly", "(store) => store.getAll()");
const putDrills = (rows: readonly DrillRow[]) =>
  inDrills(
    "readwrite",
    `(store) => { for (const row of ${JSON.stringify(rows)}) store.put(row); }`,
  );

const isSignedIn = `__PAGE_DATA__.user != null`;

/** Presses a button once it has stood in one place for a quarter of a second: an account's page fills in after it loads. */
async function pressStill(visit: Visit, text: string): Promise<void> {
  const place = `(() => {
    const button = [...document.querySelectorAll("button")].find((e) => e.textContent.trim() === ${JSON.stringify(text)} && !e.disabled);
    if (button == null) return null;
    const { left, top } = button.getBoundingClientRect();
    return Math.round(left) + "," + Math.round(top + scrollY);
  })()`;
  await visit.check(
    `the button "${text}" stands still`,
    `(async () => {
      const before = ${place};
      await new Promise((resolve) => setTimeout(resolve, 250));
      return before != null && before === ${place};
    })()`,
  );
  await visit.pressButton(text);
}

/** Signs out with the button, and past the question whether to leave keystrokes behind that the account has not got. */
async function signOut(visit: Visit): Promise<void> {
  await visit.goTo("/account");
  await pressStill(visit, "Sign out");
  const anyway = `[...document.querySelectorAll("button")].find((e) => e.textContent.trim() === "Sign out anyway")`;
  await visit.check(
    "Sign out signs out, or asks",
    `(document.readyState === "complete" && !(${isSignedIn})) || ${anyway} != null`,
  );
  if (await visit.page.evaluate<boolean>(`${anyway} != null`)) {
    await pressStill(visit, "Sign out anyway");
  }
  await visit.check(
    "signed out",
    `document.readyState === "complete" && !(${isSignedIn})`,
  );
}

/** The result's own address, for somebody whose drill it is not: a drill to start or nothing to drill, and no result. */
async function showsNoDrill(
  visit: Visit,
  address: string,
  who: string,
): Promise<void> {
  await visit.goTo("/robots.txt"); // The address differs in its fragment alone, which would load nothing.
  await visit.goTo(address);
  await visit.check(
    `the drill page has settled for ${who}`,
    `document.querySelector('[data-gt="drill-nothing"], [data-gt="drill-pass-mark"]') != null`,
  );
  const drill = await visit.page.evaluate<string | null>(
    `document.querySelector('[data-gt="drill-result"], [data-gt="drill-verse-result"], [data-gt="drill-left"]')?.innerText ?? null`,
  );
  if (drill != null) {
    throw new Error(`Not so: ${who} sees no drill of another person: ${drill}`);
  }
}

/** Learn, for somebody who has verses to drill and drilled none of them. A person without verses has another Learn. */
async function listsNoDrill(visit: Visit, who: string): Promise<void> {
  await visit.goTo(learnRowPath("ways"));
  await visit.check(
    `Learn has drills for ${who}`,
    `document.querySelector('[data-gt="drill-list"] [data-gt="drill"]') != null`,
  );
  // The list of what was drilled is read from the browser on its own, and nothing says when that is done.
  const drilled = await visit.page.evaluate<string | null>(
    `new Promise((resolve) => setTimeout(resolve, 1000)).then(() => document.querySelector('[data-gt="drilled"]')?.innerText ?? null)`,
  );
  if (drilled != null) {
    throw new Error(`Not so: Learn shows ${who} no drill: ${drilled}`);
  }
}

export async function drillResult(visit: Visit, out: string) {
  const { page, width } = visit;
  const emails = ["drill-a@example.com", "drill-b@example.com"] as const;
  const [first, second] = emails;
  for (const email of emails) {
    await removeOldAccount(visit, await visit.newToken!(email));
  }
  const clear = async () => {
    for (const email of emails) {
      await removeOldAccount(visit, await visit.newToken!(email));
    }
  };
  try {
    await checkDrills(visit, out, first, second);
  } catch (err) {
    await writeFile(
      join(out, `drill-result-fault-${width}.png`),
      await page.screenshot({ full: true }),
    ).catch(() => {});
    // The fault of the flow is the one to report.
    await clear().catch((cause) => console.error("Accounts are left:", cause));
    throw err;
  }
  return clear;
}

async function checkDrills(
  visit: Visit,
  out: string,
  first: string,
  second: string,
): Promise<void> {
  const { page } = visit;
  const seed = await coachSeed(530, Date.now(), { missRate: 0.06 });
  await seedBrowser(visit, seed);
  const stores = [
    ["Read's verses", readOwnedDbName, readOwnedStoreName],
    ["keystroke records", keysDbName, keysStoreName],
    ["lessons", "history", "history"],
  ] as const;
  const counts = async () => {
    const found: string[] = [];
    for (const [name, db, store] of stores) {
      found.push(
        `${name} ${await page.evaluate<number>(idbCountExpression(db, store))}`,
      );
    }
    return found.join(", ");
  };
  const before = await counts();

  // A clean verse, signed out.
  await visit.goTo(drillPath({ kind: "clean" }));
  await visit.sees("Pass:");
  const keys = await visit.keys();
  await visit.startTyping();
  await visit.typeKeys(keys);
  await visit.check(
    "the verse's result says the misses in the drill and before, with a word and a shape",
    `(() => {
      const notice = document.querySelector('[data-gt="drill-verse-result"]');
      return /passed/i.test(notice?.innerText) && /\\d+ miss(es)?\\b.*\\d+(\\.\\d+)? before/i.test(notice.innerText.replace(/\\s+/g, " ")) &&
        /misses/i.test(notice.querySelector("[data-way]")?.innerText) && notice.querySelector("[data-way] svg, [data-way] span") != null;
    })()`,
  );

  // The costly words of a chapter: two rounds and the first word of the third, which passes it. Then he leaves.
  await visit.goTo(wordsDrill);
  await visit.check(
    "the drill's words are listed",
    `document.querySelectorAll("[data-clean]").length > 1`,
  );
  const words = await page.evaluate<number>(
    `document.querySelectorAll("[data-clean]").length`,
  );
  await typePhrases(visit, 2 * words + 1);
  await visit.goTo(GutentypePaths.learn);
  await visit.goTo(wordsDrill);
  await lacksNothing(
    visit,
    "a drill left partway says so, and keeps the word passed",
    drillLeftLacks(1, words),
  );

  // All of it.
  await typePhrases(visit);
  await lacksNothing(
    visit,
    "the finished drill has a result for each word",
    drillResultLacks(words),
  );
  await pictures(visit, out, "drill-result");
  const said = await page.evaluate<string>(resultText);
  const address = await page.evaluate<string>(
    `location.pathname + location.search + location.hash`,
  );
  const sameResult = async (when: string) => {
    await visit.check(
      `the same result ${when}`,
      `${resultText} === ${JSON.stringify(said)}`,
    );
  };
  await page.reload();
  await sameResult("after a reload");
  const after = await counts();
  if (after !== before) {
    throw new Error(`Not so: a drill writes only itself (${before}; ${after})`);
  }
  await visit.goTo(learnRowPath("ways"));
  await visit.check(
    "Learn lists what was drilled",
    `/passed/i.test(document.querySelector('[data-gt="drilled"]')?.innerText)`,
  );

  // Done signed out, it is the first account's to sign in. It leaves with that account.
  await signIn(visit, await visit.newToken!(first));
  await visit.goTo(address);
  await sameResult("for the account that signed in after it");
  const kept = await page.evaluate<DrillRow[]>(allDrills);
  if (
    kept.length !== 3 ||
    kept.some(({ owner }) => typeof owner !== "string")
  ) {
    throw new Error(
      `Not so: the account has the three drills (${kept.length})`,
    );
  }
  const stored = async (what: string, count: number) => {
    await visit.check(
      what,
      `${allDrills}.then(({ length }) => length === ${count})`,
    );
  };
  await signOut(visit);
  await stored("signing out takes the drills out of the browser", 0);
  await showsNoDrill(visit, address, "the signed-out browser");

  // A second account with verses of its own, and the first one's drills put back beside it: they are there, and it is
  // not shown them.
  await seedBrowser(visit, seed);
  await visit.goTo(learnRowPath("ways"));
  await stored("no drill is left", 0);
  await page.evaluate(putDrills(kept));
  await signIn(visit, await visit.newToken!(second));
  await showsNoDrill(visit, address, "the second account");
  await listsNoDrill(visit, "the second account");
  await stored("the first account's drills are in the browser meanwhile", 3);
  await signOut(visit);
  await stored("signing out leaves another account's drills alone", 3);

  // The first one again: what the second was not shown is a result that can be shown.
  await signIn(visit, await visit.newToken!(first));
  await visit.goTo(address);
  await sameResult("for the first account again");
  await visit.goTo("/account");
  await page.evaluate("window.confirm = () => true");
  await pressStill(visit, "Delete account");
  await visit.check(
    "the account is deleted",
    `location.pathname !== "/account" && document.readyState === "complete" && !(${isSignedIn})`,
  );
  await stored("deleting the account takes its drills out of the browser", 0);
  await showsNoDrill(visit, address, "the browser of a deleted account");
  const status = await page.evaluate<number>(deleteAccount);
  if (status !== 403) {
    throw new Error(`Not so: nobody is signed in any more (${status})`);
  }
}
