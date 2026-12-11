/*
 * A browser with some history, the same one every time: one finished chapter (John 1), one in progress (John 5, two
 * verses in, with its omitted verse 4 still ahead), one finished book (3 John) and thirty finished lessons. It is
 * what a signed-out person's browser holds, so it goes straight into the page's two IndexedDB databases.
 */

/** A row of Read progress, as `@gutentype/read` stores it. */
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

/**
 * The expression that writes a seed into the databases of the page it runs in, before the app opens them. In a browser
 * that already has verses or lessons of somebody's it writes nothing and throws, unless told to go over them.
 */
export function seedExpression(
  seed: Seed,
  { overHistory = false }: { readonly overHistory?: boolean } = {},
): string {
  return `(async () => {
    const seed = ${JSON.stringify(seed)};
    const read = ["gutentype-read", "rows", { keyPath: ["pack", "book", "chapter", "verse"] }];
    const lessons = ["history", "history", { autoIncrement: true }];
    const open = (mode, [name, store, options], work) => new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(store)) {
          request.result.createObjectStore(store, options);
        }
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction(store, mode);
        const asked = work(tx.objectStore(store));
        tx.oncomplete = () => { db.close(); resolve(asked?.result); };
        tx.onerror = () => { db.close(); reject(tx.error); };
      };
    });
    const count = (where) => open("readonly", where, (store) => store.count());
    const fill = (where, rows) => open("readwrite", where, (store) => {
      for (const row of rows) store.put(row);
    });
    if (!${overHistory}) {
      const verses = await count(read);
      const typed = await count(lessons);
      if (verses > 0 || typed > 0) {
        throw new Error(
          "Nothing was written: this browser already has " + verses + " typed verses and " + typed + " lessons. " +
          "Use a browser profile of its own."
        );
      }
    }
    await fill(read, seed.read);
    await fill(lessons, seed.lessons);
    return true;
  })()`;
}
