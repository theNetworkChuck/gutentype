/*
 * A browser with some history, the same one every time: one finished chapter (John 1), one in progress (John 5, two
 * verses in, with its omitted verse 4 still ahead), one finished book (3 John) and thirty finished lessons. It is
 * what a signed-out person's browser holds, so it goes straight into the page's two IndexedDB databases.
 */

import { accountHeader } from "@gutentype/content";

/** A row of Read progress, as `@gutentype/read` stores it beside its owner. */
export type ReadRow = {
  readonly pack: string;
  readonly book: string;
  readonly chapter: number;
  readonly verse: number;
  readonly speed: number;
  readonly accuracy: number;
  readonly ts: number;
};

/** A finished lesson, as Keybr's `resultToJson` stores it. */
export type LessonRow = {
  readonly l: string;
  readonly m: string;
  readonly ts: number;
  readonly n: number;
  readonly t: number;
  readonly e: number;
  readonly h: Record<
    string,
    { readonly h: number; readonly m: number; readonly t: number }
  >;
};

export type Seed = {
  readonly read: readonly ReadRow[];
  readonly lessons: readonly LessonRow[];
};

const hour = 3_600_000;

/** The verses typed: the whole of John 1 and 3 John, and John 5:1-2. */
const typed = [
  { book: "john", chapter: 1, verses: 51 },
  { book: "3-john", chapter: 1, verses: 14 },
  { book: "john", chapter: 5, verses: 2 },
] as const;

/** Milliseconds per letter: the first six are learned, the next two are being learned, the rest are still locked. */
const letters: readonly (readonly [letter: string, slow: number])[] = [
  ["e", 170],
  ["t", 190],
  ["a", 200],
  ["o", 210],
  ["n", 230],
  ["h", 260],
  ["i", 420],
  ["s", 520],
];

export function makeSeed(now: number): Seed {
  const read = typed.flatMap(({ book, chapter, verses }, part) =>
    Array.from({ length: verses }, (_, i): ReadRow => {
      const wave = Math.sin(i + part);
      return {
        pack: "bsb",
        book,
        chapter,
        verse: i + 1,
        speed: Math.round(210 + wave * 30),
        accuracy: Math.round((0.97 + wave * 0.02) * 1000) / 1000,
        ts: now - (3 - part) * 24 * hour + i * 60_000,
      };
    }),
  );
  // Three lessons a day for ten days, getting faster.
  const lessons = Array.from({ length: 30 }, (_, i): LessonRow => {
    const slower = 1.5 - i / 60 + Math.sin(i) * 0.05;
    const h = Object.fromEntries(
      letters.map(([letter, time], rank) => [
        String(letter.codePointAt(0)),
        {
          h: 14,
          m: (i + rank) % 5 === 0 ? 1 : 0,
          t: Math.round(time * slower),
        },
      ]),
    );
    return {
      l: "en-us",
      m: "generated",
      ts: now - (10 - Math.floor(i / 3)) * 24 * hour + (i % 3) * 5 * 60_000,
      n: 112,
      t: Math.round(112 * 265 * slower),
      e: i % 4,
      h,
    };
  });
  return { read, lessons };
}

/** How many BSB verses the server has for the account the page was made for, which the request has to name. */
export const accountVerses = `fetch("/_/gutentype/read?pack=bsb", { headers: { "${accountHeader}": __PAGE_DATA__.user?.id ?? "" } }).then((r) => r.json()).then(({ rows }) => rows.length)`;

/**
 * The expression that writes a seed into the databases of the page it runs in, before the app opens them. In a browser
 * that already has verses or lessons of somebody's it writes nothing and throws, unless told to go over them.
 *
 * Nobody else, another tab of the site included, can write between the look and the seed: a database is looked into and
 * written to in one transaction. A transaction cannot span the two databases, so there is one in each, and they go step
 * by step: both look, both write, both end. The one that is ahead stays open by looking again. Whatever goes wrong in
 * either undoes both.
 */
export function seedExpression(
  seed: Seed,
  { overHistory = false }: { readonly overHistory?: boolean } = {},
): string {
  return `(async () => {
    const seed = ${JSON.stringify(seed)};
    const open = (name, stores) => new Promise((resolve, reject) => {
      const [[store]] = stores;
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => {
        for (const [store, options] of stores) {
          if (!request.result.objectStoreNames.contains(store)) {
            request.result.createObjectStore(store, options);
          }
        }
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve({ db: request.result, store });
    });
    const verses = await open("gutentype-read-owned", [
      ["rows", { keyPath: ["owner", "pack", "book", "chapter", "verse"] }],
      ["marks", {}],
    ]);
    const lessons = await open("history", [["history", { autoIncrement: true }]]);
    verses.rows = seed.read.map((row) => ({ ...row, owner: 0 })); // Typed signed out.
    lessons.rows = seed.lessons;
    const both = [verses, lessons];
    for (const one of both) one.step = 0;
    const taken = () => !${overHistory} && both.some(({ found }) => found > 0);
    let failed = false;
    const fill = (one) => new Promise((resolve, reject) => {
      const tx = one.db.transaction(one.store, "readwrite");
      const store = tx.objectStore(one.store);
      const next = (done) => {
        const count = store.count();
        count.onsuccess = () => {
          // Answered, so everything asked for before it is done.
          if (one.step < done) one.step = done;
          if (done === 1) one.found = count.result;
          if (failed || taken()) {
            tx.abort();
          } else if (both.some(({ step }) => step < done)) {
            next(done);
          } else if (done === 1) {
            try {
              for (const row of one.rows) store.put(row);
              next(2);
            } catch (err) {
              reject(err);
              tx.abort();
            }
          }
        };
      };
      next(1);
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error ?? new Error("Nothing was written"));
    }).catch((err) => {
      failed = true;
      throw err;
    });
    const ends = await Promise.allSettled(both.map(fill));
    for (const { db } of both) db.close();
    if (taken()) {
      throw new Error(
        "Nothing was written: this browser already has " + verses.found + " typed verses and " + lessons.found + " lessons. " +
        "Use a browser profile of its own."
      );
    }
    for (const { status, reason } of ends) {
      if (status === "rejected") throw reason;
    }
    return true;
  })()`;
}
