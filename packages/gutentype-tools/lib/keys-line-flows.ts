import { accountHeader, loadBook, Pack } from "@gutentype/content";
import {
  compactVerse,
  keysDbName,
  keysPath,
  keysStoreName,
  makeTypist,
} from "@gutentype/engine";
import { deleteAccount, removeOldAccount, signIn } from "./challenge-sync.ts";
import { type Flow, type Visit } from "./flows.ts";
import { pictures } from "./front-flows.ts";
import { capture } from "./keys-sync-flows.ts";
import {
  coachBeginner,
  coachSeed,
  coachSeedExpression,
  type ReadRow,
} from "./seed.ts";

/* Learn past the letters says whether the keystrokes typed in Read are saved (ISC-204). */

const line = `document.querySelector('[data-gt="keys-line"]')`;
const unranked = `document.querySelector('[data-gt="score-unranked"]')`;
const coachPage = `document.querySelector('[data-gt="learn-coach"]') != null`;
const state = (name: string) => `${line}?.dataset.state === "${name}"`;

/** The whole of John typed by a made-up person, left in this browser as Read leaves it for someone signed out. */
async function typedSignedOut(visit: Visit): Promise<void> {
  const { chapters } = await loadBook(Pack.BSB, "john");
  const typist = makeTypist({ seed: 204, wpm: 54 });
  const verses = chapters.flatMap((texts, c) =>
    texts.flatMap((text, v) =>
      text === "" ? [] : [{ chapter: c + 1, verse: v + 1, text }],
    ),
  );
  const start = Date.now() - (verses.length + 1) * 60_000;
  const rows = verses.map(({ text, ...ref }, i) => ({
    ...compactVerse(
      typist.verse(
        { pack: "bsb", book: "john", ...ref },
        text,
        start + i * 60_000,
      ),
    ),
    owner: 0,
    sent: false,
  }));
  await visit.goTo("/learn"); // The app makes its own database.
  await visit.check(
    "the app made the record's database",
    `indexedDB.databases().then((all) => all.some(({ name }) => name === ${JSON.stringify(keysDbName)}))`,
  );
  await visit.goTo("/robots.txt"); // The app's own origin, and nothing running.
  await visit.page.evaluate(`new Promise((resolve, reject) => {
    const request = indexedDB.open(${JSON.stringify(keysDbName)});
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction(${JSON.stringify(keysStoreName)}, "readwrite");
      for (const row of ${JSON.stringify(rows)}) tx.objectStore(${JSON.stringify(keysStoreName)}).put(row);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onabort = () => reject(tx.error);
    };
  })`);
}

/** Opens Learn and counts the requests to the keystroke address that carry something away. */
async function watched(visit: Visit) {
  const { sent, stop } = await capture(visit);
  return {
    stop,
    writes: () =>
      [...sent.values()].filter(
        ({ url, method }) => url.includes(keysPath) && method !== "GET",
      ).length,
  };
}

/** Counts keystroke records the server holds for the signed-in account on BSB. */
async function serverKeyCount(visit: Visit): Promise<number> {
  return await visit.page.evaluate<number>(
    `fetch(${JSON.stringify(`${keysPath}?pack=bsb`)}, {
      headers: { ${JSON.stringify(accountHeader)}: __PAGE_DATA__.user?.id ?? "" },
    }).then((r) => r.json()).then(({ rows }) => rows.length)`,
  );
}

/** Clears the browser's IndexedDB databases and localStorage between sub-scenarios. */
async function wipeBrowser(visit: Visit): Promise<void> {
  await visit.goTo("/robots.txt");
  await visit.page.evaluate(`(async () => {
    localStorage.clear();
    sessionStorage.clear();
    const dbs = await indexedDB.databases();
    await Promise.all(
      dbs.map(({ name }) => new Promise((resolve) => {
        if (!name) return resolve();
        const req = indexedDB.deleteDatabase(name);
        req.onsuccess = req.onerror = req.onblocked = () => resolve();
      })),
    );
  })()`);
}

async function signedOut(visit: Visit, out: string) {
  await typedSignedOut(visit);
  const { writes, stop } = await watched(visit);
  try {
    await visit.goTo("/learn");
    await visit.check("Learn shows the coach shell", coachPage);
    await visit.check("the line says signed out", state("signed-out"));
    await visit.sees(
      "Your keystrokes stay in this browser.",
      "Signing in can keep them.",
    );
    await pictures(visit, out, "keys-line-signed-out");
    if (writes() !== 0) throw new Error("Not so: nothing is sent signed out");
  } finally {
    stop();
  }
}

async function agree(visit: Visit, out: string) {
  await removeOldAccount(visit);
  await typedSignedOut(visit);
  await signIn(visit, await visit.newToken!());
  const { writes, stop } = await watched(visit);
  try {
    await visit.goTo("/learn");
    await visit.check("Learn shows the coach shell", coachPage);
    await visit.check("the line asks", state("ask"));
    await visit.sees(
      "Your keystrokes are only in this browser.",
      "Key timing like this can identify a person.",
    );
    await visit.check(
      "the score says why it has no rank and points at the line",
      `${unranked}?.querySelector("a")?.getAttribute("href") === "#keys"`,
    );
    await pictures(visit, out, "keys-line-ask");
    if (writes() !== 0)
      throw new Error("Not so: nothing is sent before I agree");
    await visit.pressButton("I agree");
    await visit.check("the line says they are saved", state("kept"));
    await visit.sees("Saved to your account");
    await visit.check("the score no longer says why", `${unranked} == null`);
    if (writes() === 0) throw new Error("Not so: the press sends them");
    await visit.goTo("/learn");
    await visit.check("saved after a reload too", state("kept"));
    await pictures(visit, out, "keys-line-saved");
  } finally {
    stop();
  }
  return async () => {
    const status = await visit.page.evaluate<number>(deleteAccount);
    if (status >= 300) throw new Error(`Not so: deleted (${status})`);
  };
}

/**
 * ISC-204 complete flow: all four line states (signed-out, ask, waiting, kept), nothing sent before I agree,
 * server holds the browser's records after the press, and a beginner still on the letters is pointed at Account.
 */
async function allFourStates(visit: Visit, out: string) {
  const { page } = visit;
  const now = Date.now();
  await removeOldAccount(visit);

  // 1. Signed-out state with 87 seeded verses past the letters.
  const seed = await coachSeed(87, now);
  await wipeBrowser(visit);
  await page.evaluate(coachSeedExpression(seed));

  const { writes, stop } = await watched(visit);
  try {
    await visit.goTo("/learn");
    await visit.check("Learn shows the coach shell", coachPage);
    await visit.check("the line says signed out", state("signed-out"));
    await visit.sees(
      "Your keystrokes stay in this browser.",
      "Signing in can keep them.",
    );
    await pictures(visit, out, "learn-keys-line-signed-out");
    if (writes() !== 0) throw new Error("Not so: nothing is sent signed out");

    // 2. Signed-in, not agreed: ask state, nothing sent before press.
    await signIn(visit, await visit.newToken!());
    await visit.goTo("/learn");
    await visit.check("the line asks", state("ask"));
    await visit.sees(
      "Your keystrokes are only in this browser.",
      "Key timing like this can identify a person.",
    );
    await visit.check(
      "the score points at #keys on Learn",
      `${unranked}?.querySelector("a")?.getAttribute("href") === "#keys"`,
    );
    await pictures(visit, out, "learn-keys-line-ask");
    if (writes() !== 0)
      throw new Error("Not so: nothing is sent before I agree");

    // 3. Agreed, upload fails once -> waiting state shows how many verses are waiting.
    const blockPut = page.listen(({ method, params }) => {
      if (method !== "Fetch.requestPaused") return;
      if (params.request.method === "PUT") {
        page
          .call("Fetch.fulfillRequest", {
            requestId: params.requestId,
            responseCode: 503,
            responseHeaders: [
              { name: "Content-Type", value: "application/json" },
            ],
            body: Buffer.from("{}").toString("base64"),
          })
          .catch(() => {});
      } else {
        page
          .call("Fetch.continueRequest", { requestId: params.requestId })
          .catch(() => {});
      }
    });
    await page.call("Fetch.enable", {
      patterns: [{ urlPattern: `*${keysPath}*` }],
    });
    try {
      await visit.pressButton("I agree");
      await visit.check("the line shows waiting", state("waiting"));
      await visit.sees("waiting", "to be sent to your account.");
      await pictures(visit, out, "learn-keys-line-waiting");
    } finally {
      blockPut();
      await page.call("Fetch.disable");
    }

    // 4. Reload with server reachable -> kept state + server holds all 87 records.
    await visit.goTo("/learn");
    await visit.check("the line says saved", state("kept"));
    await visit.sees("Saved to your account", "87 verses");
    await visit.check("the score no longer says why", `${unranked} == null`);
    const keptOnServer = await serverKeyCount(visit);
    if (keptOnServer !== seed.records.length) {
      throw new Error(
        `Not so: server holds ${keptOnServer} records, expected ${seed.records.length}`,
      );
    }
    await pictures(visit, out, "learn-keys-line-kept");
  } finally {
    stop();
  }

  // Delete the first account so the beginner check starts with a clean unagreed account.
  const deletedFirst = await page.evaluate<number>(deleteAccount);
  if (deletedFirst >= 300) {
    throw new Error(`Not so: deleted first account (${deletedFirst})`);
  }

  // 5. Beginner still on the letters: Learn stays Keybr's lessons, score readout points at /account.
  const { chapters } = await loadBook(Pack.BSB, "john");
  const beginnerTypist = makeTypist({ seed: 2040, wpm: 22, missRate: 0.04 });
  const johnVerses = chapters[0]
    .map((text, idx) => ({ verse: idx + 1, text }))
    .filter(({ text }) => text !== "")
    .slice(0, 25);
  const beginnerRecords = johnVerses.map(({ verse, text }, i) =>
    beginnerTypist.verse(
      { pack: "bsb", book: "john", chapter: 1, verse },
      text,
      now - (26 - i) * 60_000,
    ),
  );
  const beginnerRead: ReadRow[] = beginnerRecords.map((r) => ({
    pack: r.pack,
    book: r.book,
    chapter: r.chapter,
    verse: r.verse,
    speed: 110,
    accuracy: 0.96,
    ts: r.finishedAt,
  }));
  const beginner = {
    ...coachBeginner(now),
    read: beginnerRead,
    records: beginnerRecords,
  };
  await wipeBrowser(visit);
  await page.evaluate(coachSeedExpression(beginner));
  await signIn(visit, await visit.newToken!());
  await visit.goTo("/learn");
  await visit.check(
    "beginner still gets Keybr lessons, not the coach shell",
    `!(${coachPage})`,
  );
  await visit.goTo("/");
  await visit.check(
    "beginner score readout points at Account card",
    `${unranked}?.querySelector("a")?.getAttribute("href") === "/account"`,
  );
  await pictures(visit, out, "learn-keys-line-beginner");

  return async () => {
    const status = await visit.page.evaluate<number>(deleteAccount);
    if (status >= 300) throw new Error(`Not so: deleted (${status})`);
  };
}

export const keysLineFlows: readonly Flow[] = [
  {
    id: "keys-line-signed-out",
    address: "/learn",
    reach: "Signed out, open Learn with a book typed in Read.",
    can: "Read where the keystrokes are.",
    proof:
      "The line says they stay in this browser and that signing in can keep them, and nothing is sent.",
    fresh: true,
    run: signedOut,
  },
  {
    id: "keys-line-agree",
    address: "/learn",
    reach:
      "Type in Read signed out, sign in with a link, open Learn and press I agree.",
    can: "Send the keystrokes to the account and see that they are saved.",
    proof:
      "Nothing is sent before the press. The score says why it has no rank until then. After it the line says Saved to your account, also after a reload.",
    fresh: true,
    signsIn: true,
    run: agree,
  },
  {
    id: "learn-keys-line",
    address: "/learn",
    reach:
      "Open Learn across all four keystroke-line states (signed out, ask, waiting, saved) and open the front page as a beginner still on the letters.",
    can: "See where keystrokes live in every state, send them on I agree, and reach Account when still on the letters.",
    proof:
      "All four states show their line; nothing is sent before I agree; after the press the server holds the browser's records; a beginner still gets Keybr's lessons and the score readout points at /account.",
    fresh: true,
    signsIn: true,
    run: allFourStates,
  },
];
