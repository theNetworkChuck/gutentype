/*
 * ISC-167: what the browser stores of the keystrokes is named, in plain words on `/privacy` and by its real names in
 * CONTRACTS § 6. The names are the ones the sync itself writes here, so a new one fails until it is written down.
 */
import { deepEqual, match, ok } from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { mock, test } from "node:test";
import { privacyCopy } from "@gutentype/content";
import {
  createKeysStore,
  eraseKeys,
  keysAgreement,
  makeTypist,
  openKeys,
} from "@gutentype/engine";
import { IDBFactory } from "fake-indexeddb";

const contracts = await readFile(
  new URL("../../gutentype-tools/docs/CONTRACTS.md", import.meta.url),
  "utf8",
);
const stored = /^## 6\..*?(?=^## 7\.)/ms.exec(contracts)![0];

/** Storage that remembers every name ever written to it. */
class Marks {
  readonly items = new Map<string, string>();
  readonly written = new Set<string>();
  getItem = (key: string) => this.items.get(key) ?? null;
  setItem = (key: string, value: string) => {
    this.written.add(key);
    this.items.set(key, value);
  };
  removeItem = (key: string) => void this.items.delete(key);
}

test("ISC-167: CONTRACTS section 6 names every place the keystroke sync writes to in the browser", async (t) => {
  const marks = { localStorage: new Marks(), sessionStorage: new Marks() };
  for (const [name, value] of Object.entries(marks)) {
    const before = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true });
    t.after(() => {
      if (before != null) Object.defineProperty(globalThis, name, before);
      else delete (globalThis as Record<string, unknown>)[name];
    });
  }
  const row = makeTypist({ seed: 6 }).verse(
    { pack: "bsb", book: "john", chapter: 1, verse: 1 },
    "A made-up line.",
    100_000,
  );
  mock.method(globalThis, "fetch", async (path: string, init: RequestInit) =>
    init.method === "PUT"
      ? new Response(null, { status: 204 })
      : Response.json({
          rows: [],
          next: path.includes("after") ? null : "100000",
        }),
  );
  t.after(() => mock.restoreAll());
  const db = new IDBFactory();
  const store = createKeysStore(db);
  store.record(row);
  await store.settled();
  keysAgreement.onForm("google");
  keysAgreement.onForm({ email: "person@example.com" });
  await openKeys({ id: "person", email: "person@example.com" }, store);
  await eraseKeys("person", store);
  keysAgreement.forget("person");

  const names = new Set(
    [...marks.localStorage.written, ...marks.sessionStorage.written].map(
      (key) =>
        key.replace("person", "<user id>").replace(/\.bsb$|\.kjv$/, ".<pack>"),
    ),
  );
  deepEqual([...names].sort(), [
    "gutentype.keys-agreed",
    "gutentype.keys-agreed.<user id>",
    "gutentype.keys-erase",
    "gutentype.keys-pulled.<user id>.<pack>",
  ]);
  const opened = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = db.open("gutentype-keystrokes");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  for (const name of opened.objectStoreNames) names.add(name);
  for (const name of ["sent", "notKept", "heldFor"]) names.add(name);
  opened.close();
  for (const { name } of await db.databases()) names.add(name!);
  for (const name of names) ok(stored.includes(`\`${name}\``), name);
});

test("ISC-167: /privacy says what the browser keeps of the keystrokes, for how long, and for whom", () => {
  const says = {
    "If you never sign in": [
      /this browser also keeps every key you pressed, with its timing and whether it was right \(in IndexedDB/,
      /The record stays until you clear this site's data, and your score is worked out from it/,
      /Typing on a phone's touch keyboard is recorded too and does not count toward the score, and neither does a verse typed faster than a person can type/,
    ],
    "If you sign in": [
      /held in this browser for the first account that signs in after them/,
      /their keystrokes are not sent until that person agrees/,
      /signs out without agreeing, the keystrokes stay in this browser for that account, and no other account gets them/,
      /holds a copy of your Read keystrokes as well, under your account's id/,
      /the page says how many before it removes anything, and signing out anyway removes them for good/,
      /finished more than ten minutes ahead of our server's clock is not taken until that time has come/,
      /at most 150,000 verses/,
      /typed faster than a person can type do not count and are not kept with your account/,
      /The leaderboard shows nothing else about you/,
      /how far it has read your keystrokes from your account and whether it still has a copy to delete/,
    ],
    "Deleting your account": [
      /your Read keystrokes in the browser you do it in are deleted too/,
      /It stays there until you clear this site's data in that browser; the day records also go when someone signs in there/,
    ],
  };
  for (const [heading, phrases] of Object.entries(says)) {
    const text = privacyCopy.sections
      .find((section) => section.heading === heading)!
      .paragraphs.join(" ");
    for (const phrase of phrases) match(text, phrase);
  }
});
