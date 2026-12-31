import { loadBook, Pack } from "@gutentype/content";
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

/* Learn past the letters says whether the keystrokes typed in Read are saved (ISC-204). */

const line = `document.querySelector('[data-gt="keys-line"]')`;
const unranked = `document.querySelector('[data-gt="score-unranked"]')`;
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

async function signedOut(visit: Visit, out: string) {
  await typedSignedOut(visit);
  const { writes, stop } = await watched(visit);
  try {
    await visit.goTo("/learn");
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
];
