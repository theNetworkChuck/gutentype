import { loadBook, Pack } from "@gutentype/content";
/*
 * A browser with some history, the same one every time: one finished chapter (John 1), one in progress (John 5, two
 * verses in, with its omitted verse 4 still ahead), one finished book (3 John) and thirty finished lessons. It is
 * what a signed-out person's browser holds, so it goes straight into the page's two IndexedDB databases.
 */
import { accountHeader } from "@gutentype/content";
import {
  compactVerse,
  type DrillResult,
  type DrillResultItem,
  drillsDbName,
  drillsStoreName,
  type HistoryOptions,
  keysDbName,
  keysStoreName,
  type TypedVerse,
  typeHistory,
  type VerseLocation,
  verseNumbers,
} from "@gutentype/engine";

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

/** A seed that has keystroke records as well: what a signed-out person past the letters has in the browser. */
export type CoachSeed = Seed & { readonly records: readonly TypedVerse[] };

export type CoachSeedOptions = Omit<HistoryOptions, "until"> & {
  /** How many of the latest verses have a keystroke record. Every one, unless it says otherwise. */
  readonly withRecords?: number;
};

type SeedVerse = VerseLocation & { readonly text: string };

async function versesOf(
  pack: Pack,
  books = pack.info.books.map(({ id }) => id),
): Promise<SeedVerse[]> {
  const texts = await Promise.all(books.map((id) => loadBook(pack, id)));
  return texts.flatMap(({ id, chapters }) =>
    chapters.flatMap((verses, c) =>
      verses.flatMap((text, v) =>
        text === ""
          ? []
          : [{ pack: pack.id, book: id, chapter: c + 1, verse: v + 1, text }],
      ),
    ),
  );
}

/**
 * Which verses a person with so many has typed, in the order typed. A few are the first of Acts 13; up to 530 they end
 * with its last verse, so that Acts 13 is the chapter just finished; the whole Bible is every verse of the BSB, and of
 * the KJV the sixteen that the BSB leaves out.
 */
export async function coachVerses(count: number): Promise<SeedVerse[]> {
  const bsb = Pack.BSB;
  const upTo = await versesOf(bsb, ["john", "acts"]);
  const first = upTo.findIndex((v) => v.book === "acts" && v.chapter === 13);
  const next = upTo.findIndex((v) => v.book === "acts" && v.chapter === 14);
  if (count < next - first) return upTo.slice(first, first + count);
  if (count <= next) return upTo.slice(next - count, next);
  const all = [
    ...(await versesOf(bsb)),
    ...(await versesOf(Pack.KJV)).filter(({ book, chapter, verse }) =>
      bsb.isOmitted(book, chapter, verse),
    ),
  ];
  if (count > all.length) throw new RangeError("More verses than the Bible");
  return all.slice(0, count);
}

/** Thirty lessons that type every letter well over the target speed, so that Keybr has unlocked all 26. */
export function allLetters(before: number): LessonRow[] {
  const h = Object.fromEntries(
    [..."abcdefghijklmnopqrstuvwxyz"].map((letter) => [
      String(letter.codePointAt(0)),
      { h: 5, m: 0, t: 150 },
    ]),
  );
  return Array.from({ length: 30 }, (_, i) => ({
    l: "en-us",
    m: "generated",
    ts: before - (30 - i) * 5 * 60_000,
    n: 156,
    t: 156 * 150,
    e: 0,
    h,
  }));
}

/**
 * A person past the letters with so many verses of Read behind them, the last one finished at `now`. The counts the
 * coach is tested on are the engine's `historyCounts`. `coachBeginner` is a person still on the letters.
 */
export async function coachSeed(
  count: number,
  now: number,
  { withRecords = count, ...options }: CoachSeedOptions = {},
): Promise<CoachSeed> {
  const typed = typeHistory(await coachVerses(count), {
    // At 30 verses a day the whole Bible would take almost three years.
    perDay: count > 1000 ? 90 : 30,
    ...options,
    until: now,
  });
  const read = typed.map((record): ReadRow => {
    const { pack, book, chapter, verse, finishedAt } = record;
    const { speed, accuracy } = verseNumbers(record);
    return { pack, book, chapter, verse, speed, accuracy, ts: finishedAt };
  });
  return {
    read,
    records: withRecords > 0 ? typed.slice(-withRecords) : [],
    lessons: allLetters(typed.at(0)?.finishedAt ?? now),
  };
}

/** A person with eight letters learned or being learned and nothing typed in Read: Learn is still Keybr's lessons. */
export const coachBeginner = (now: number): CoachSeed => ({
  read: [],
  records: [],
  lessons: makeSeed(now).lessons,
});

/**
 * The expression that writes a coach's seed into an empty browser: Read's rows and the lessons by `seedExpression`,
 * the one place that knows their stores, and then the keystroke records, as Read leaves them there signed out.
 */
export function coachSeedExpression({ records, ...seed }: CoachSeed): string {
  const rows = records.map((record) => ({
    ...compactVerse(record),
    owner: 0,
    sent: false,
  }));
  return `(async () => {
    await ${seedExpression(seed)};
    const rows = ${JSON.stringify(rows)};
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open(${JSON.stringify(keysDbName)}, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore("bindings");
        request.result.createObjectStore(${JSON.stringify(keysStoreName)}, { keyPath: ["owner", "finishedAt"] })
          .createIndex("owner", "owner");
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(${JSON.stringify(keysStoreName)}, "readwrite");
        for (const row of rows) tx.objectStore(${JSON.stringify(keysStoreName)}).add(row);
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error ?? new Error("No record was written"));
      });
    } finally {
      db.close();
    }
    return true;
  })()`;
}

/**
 * So many finished drills of five words each, all through a seeded history and no word twice, for the list of what was
 * drilled on Learn, which looks each word up in everything typed since.
 */
export async function drillsSeed(
  read: readonly ReadRow[],
  count: number,
): Promise<readonly DrillResult[]> {
  const used = new Set<string>();
  const drills: DrillResult[] = [];
  for (let i = 0; i < count; i++) {
    const items: DrillResultItem[] = [];
    for (
      let at = Math.floor((read.length * (i + 0.5)) / count);
      items.length < 5 && at < read.length;
      at++
    ) {
      const { pack, book, chapter, verse } = read[at];
      const { chapters } = await loadBook(Pack.ALL.get(pack), book);
      const word = chapters[chapter - 1][verse - 1]
        .match(/\b[a-z]{4,}\b/g)
        ?.find((e) => !used.has(e));
      if (word == null) continue;
      used.add(word);
      items.push({
        ...{ pack, book, chapter, verse, word, passed: true },
        before: { speed: 300, misses: 0.5 },
        drilled: { speed: 380, misses: 0 },
      });
    }
    const { pack, book, chapter, ts } =
      read[Math.floor((read.length * (i + 0.5)) / count)];
    drills.push({
      id: `seeded-${i}`,
      at: ts + 60_000,
      request: { kind: "words", pack, book, chapter },
      finished: true,
      passed: true,
      items,
    });
  }
  return drills;
}

/** The expression that puts drills into a browser as done signed out. The store is made as the page makes it. */
export const drillsSeedExpression = (drills: readonly DrillResult[]): string =>
  `new Promise((resolve, reject) => {
    const open = indexedDB.open(${JSON.stringify(drillsDbName)}, 1);
    open.onupgradeneeded = () => {
      open.result.createObjectStore(${JSON.stringify(drillsStoreName)}, { keyPath: ["owner", "id"] });
    };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(${JSON.stringify(drillsStoreName)}, "readwrite");
      for (const drill of ${JSON.stringify(drills)}) {
        tx.objectStore(${JSON.stringify(drillsStoreName)}).put({ ...drill, owner: 0 });
      }
      tx.oncomplete = () => { db.close(); resolve(true); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  })`;
