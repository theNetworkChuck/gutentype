/*
 * The whole-Bible counter: ISC-99 (a new verse adds exactly 1, a retyped one 0), ISC-100 (a reference counts once
 * whatever translation it was typed in, the total is what the active pack can be typed in, and the counter reaches it
 * and never passes it) and ISC-108 (by testament and by book, in Bible order). The rows go through Read's own store
 * where the criterion is about typing.
 */
import { test } from "node:test";
import { Pack } from "@gutentype/content";
import { deepEqual, equal, isNull, isTrue } from "rich-assert";
import { read, type VerseRow } from "./read-lane.ts";

const { BibleCounter, countBible, findNextVerse, useBibleView } =
  await import("@gutentype/challenge");
const { leadCounters } = await import("@gutentype/tools/lib/lead-counter.ts");
const { createElement } = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
const { act, renderHook } = await import("@testing-library/react");
const { fortyDaysRows, newPersonRows } =
  await import("@gutentype/challenge/lib/fixtures.ts");

const { BSB, KJV } = Pack;
const totals = [
  [BSB, 31_086],
  [KJV, 31_102],
] as const;

const row = (
  book: string,
  chapter: number,
  verse: number,
  pack: Pack = BSB,
  ts = 1,
): VerseRow => ({
  pack: pack.id,
  book,
  chapter,
  verse,
  speed: 200,
  accuracy: 0.95,
  ts,
});

/** A row for every verse the pack can be typed in. */
const everyVerse = (pack: Pack): VerseRow[] =>
  pack.info.books
    .flatMap(({ id, chapters }) =>
      chapters.flatMap((count, c) =>
        Array.from({ length: count }, (_, v) => row(id, c + 1, v + 1, pack)),
      ),
    )
    .filter((r) => !pack.isOmitted(r.book, r.chapter, r.verse));

const typed = (rows: readonly VerseRow[], pack: Pack) =>
  countBible(rows, pack).typed;

const next = (rows: readonly VerseRow[], pack: Pack = BSB) => {
  const n = findNextVerse(rows, pack);
  return n == null ? null : `${n.kind} ${n.book.id} ${n.chapter}:${n.verse}`;
};

test("both packs have the same books and the same verse numbers", () => {
  // What lets a reference typed in one pack count in the other.
  deepEqual(
    BSB.info.books.map(({ id, chapters }) => [id, chapters]),
    KJV.info.books.map(({ id, chapters }) => [id, chapters]),
  );
});

test("the total is what the active pack can be typed in", () => {
  for (const [pack, total] of totals) {
    const count = countBible(newPersonRows(), pack);
    equal(count.typed, 0);
    equal(count.total, total);
    equal(count.booksTotal, 66);
    equal(count.chaptersTotal, 1189);
  }
});

/** A browser that holds these rows, and keeps nothing else. */
const holding = (rows: readonly VerseRow[]) => ({
  read: async (pack: string) => rows.filter((r) => r.pack === pack),
  put: async () => {},
  drop: async () => {},
  erase: async () => {},
});

test("ISC-99: a new verse adds exactly 1 and a retyped verse adds 0, through Read's own store", () => {
  const store = new read.ReadProgressStore({
    local: () => holding([]),
    owner: () => null,
  });
  const now = () =>
    [...Pack.ALL].flatMap((pack) => [...store.rows(pack.id)]) as VerseRow[];
  equal(typed(now(), BSB), 0);
  store.record(row("john", 1, 1, BSB, 1));
  equal(typed(now(), BSB), 1);
  store.record(row("john", 1, 1, BSB, 2));
  equal(typed(now(), BSB), 1);
  store.record(row("john", 1, 2, BSB, 3));
  equal(typed(now(), BSB), 2);
  store.record(row("john", 1, 2, KJV, 4));
  equal(typed(now(), BSB), 2);
  equal(typed(now(), KJV), 2);
});

test("ISC-99: the pages' hook reads Read's own store, every pack of it, and follows it", async () => {
  const kept = [row("john", 1, 1, BSB), row("ruth", 1, 1, KJV)];
  const store = new read.ReadProgressStore({
    local: () => holding(kept),
    owner: () => null,
  });
  const { result, unmount } = renderHook(() => useBibleView(store, BSB));
  equal(result.current.pending, true);
  await act(() => store.settled());
  equal(result.current.pending, false);
  equal(result.current.count.typed, 2);
  act(() => store.record(row("john", 1, 2, KJV, 2)));
  equal(result.current.count.typed, 3);
  act(() => store.record(row("john", 1, 2, BSB, 3)));
  equal(result.current.count.typed, 3);
  unmount();
});

test("ISC-100: the same reference in two packs is one verse; two references are two", () => {
  for (const [pack] of totals) {
    equal(typed([row("john", 1, 1, BSB), row("john", 1, 1, KJV)], pack), 1);
    equal(typed([row("john", 1, 1, KJV), row("genesis", 1, 1, BSB)], pack), 2);
  }
});

test("ISC-100: a verse the active pack omits never counts", () => {
  equal(BSB.info.omitted.length, 16);
  for (const ref of BSB.info.omitted) {
    const [, book, chapter, verse] = /^(\S+) (\d+):(\d+)$/.exec(ref)!;
    const rows = [row(book, Number(chapter), Number(verse), KJV)];
    equal(typed(rows, BSB), 0, ref);
    equal(typed(rows, KJV), 1, ref);
  }
});

test("a row that names no verse of the Bible never counts", () => {
  const rows = [
    row("nowhere", 1, 1),
    row("john", 22, 1),
    row("john", 1, 52),
    row("john", 0, 1),
    row("john", 1, 0),
  ];
  equal(typed(rows, BSB), 0);
  equal(next(rows), "start john 1:1");
});

test("ISC-100: a full history in either pack reaches the total and never passes it", () => {
  for (const [pack, total] of totals) {
    const both = [...everyVerse(BSB), ...everyVerse(KJV)];
    for (const rows of [everyVerse(pack), both]) {
      const count = countBible(rows, pack);
      equal(count.typed, total);
      equal(count.total, total);
      equal(count.booksDone, 66);
      equal(count.chaptersDone, 1189);
      isTrue(count.books.every(({ mark }) => mark === "done"));
      isNull(findNextVerse(rows, pack));
    }
  }
  // BSB leaves 16 verses out, so all of BSB is 16 short of all of KJV.
  equal(typed(everyVerse(BSB), KJV), 31_086);
  equal(next(everyVerse(BSB), KJV), "continue matthew 17:21");
});

test("ISC-108: 66 books in Bible order, and the parts sum to the whole", () => {
  for (const [pack] of totals) {
    for (const rows of [newPersonRows(), fortyDaysRows(), everyVerse(pack)]) {
      const count = countBible(rows, pack);
      deepEqual(
        count.books.map(({ book }) => book.id),
        pack.info.books.map(({ id }) => id),
      );
      deepEqual(
        count.testaments.map(({ id, books }) => [
          id,
          books.length,
          books[0].book.id,
          books.at(-1)!.book.id,
        ]),
        [
          ["old", 39, "genesis", "malachi"],
          ["new", 27, "matthew", "revelation"],
        ],
      );
      for (const key of ["typed", "total"] as const) {
        const sum = (parts: readonly { typed: number; total: number }[]) =>
          parts.reduce((n, part) => n + part[key], 0);
        equal(sum(count.testaments), count[key]);
        equal(sum(count.books), count[key]);
      }
    }
  }
});

test("the by-book numbers agree with Read's own for rows of one pack", () => {
  const rows = fortyDaysRows().filter(({ pack }) => pack === BSB.id);
  for (const { book, ...n } of countBible(rows, BSB).books) {
    const want = read.bookProgress(rows, BSB, book);
    equal(n.typed, want.typed, book.id);
    equal(n.total, want.total, book.id);
    equal(n.chaptersDone, want.chaptersDone, book.id);
    equal(n.mark === "done", want.done, book.id);
  }
});

test("the chapters of a book sum to the book, whatever translation they were typed in", () => {
  for (const [pack] of totals) {
    for (const count of countBible(fortyDaysRows(), pack).books) {
      const { book, chapters } = count;
      deepEqual(
        chapters.map(({ chapter }) => chapter),
        book.chapters.map((_, c) => c + 1),
      );
      for (const key of ["typed", "total"] as const) {
        equal(
          chapters.reduce((n, chapter) => n + chapter[key], 0),
          count[key],
          book.id,
        );
      }
      equal(
        chapters.filter(({ mark }) => mark === "done").length,
        count.chaptersDone,
        book.id,
      );
    }
  }
  const chapter = (pack: Pack, book: string, n: number) =>
    countBible(fortyDaysRows(), pack).books.find((b) => b.book.id === book)!
      .chapters[n - 1];
  // Ruth was typed in KJV only.
  deepEqual(chapter(BSB, "ruth", 1), {
    chapter: 1,
    typed: 22,
    total: 22,
    mark: "done",
  });
  deepEqual(chapter(BSB, "genesis", 13), {
    chapter: 13,
    typed: 10,
    total: 18,
    mark: "work",
  });
  equal(chapter(BSB, "genesis", 14).mark, "new");
  // BSB leaves John 5:4 out.
  equal(chapter(BSB, "john", 5).mark, "done");
  equal(chapter(KJV, "john", 5).mark, "work");
});

test("the person 40 days in has the numbers the fixture promises", () => {
  const marks = (pack: Pack, mark: string) =>
    countBible(fortyDaysRows(), pack)
      .books.filter((b) => b.mark === mark)
      .map(({ book }) => book.id);
  equal(typed(fortyDaysRows(), BSB), 1872);
  equal(typed(fortyDaysRows(), KJV), 1872);
  deepEqual(marks(BSB, "done"), [
    "ruth",
    "jonah",
    "john",
    "philippians",
    "james",
  ]);
  deepEqual(marks(BSB, "work"), ["genesis", "psalms", "proverbs", "mark"]);
  isTrue(marks(KJV, "work").includes("john"));
  equal(next(fortyDaysRows()), "continue genesis 13:11");
});

test("ISC-102: Start opens John 1:1 for a person who has typed nothing", () => {
  equal(next([]), "start john 1:1");
  equal(next([], KJV), "start john 1:1");
});

test("ISC-102: Continue is the next untyped verse of the chapter typed last", () => {
  const rows = [1, 2, 3].map((v) => row("romans", 8, v, BSB, v));
  equal(next(rows), "continue romans 8:4");
  // A chapter opened later is the one that counts, whatever the order of the rows.
  equal(next([row("ruth", 2, 1, BSB, 9), ...rows]), "continue ruth 2:2");
  // Typed in the other translation, the verse is typed: the next one is new to the counter.
  equal(next([...rows, row("romans", 8, 4, KJV, 4)]), "continue romans 8:5");
  // A verse skipped earlier in the chapter is still the next one to type.
  equal(next([row("romans", 8, 5, BSB, 1)]), "continue romans 8:1");
  // An omitted verse is stepped over.
  const upTo36 = Array.from({ length: 36 }, (_, i) =>
    row("acts", 8, i + 1, BSB, i),
  );
  equal(next(upTo36), "continue acts 8:38");
  equal(next(upTo36, KJV), "continue acts 8:37");
});

test("ISC-102: a finished chapter goes on to the book's next open chapter, then to the next book", () => {
  const all = everyVerse(BSB);
  const of = (book: string, chapter: number, ts: number) =>
    all
      .filter((r) => r.book === book && r.chapter === chapter)
      .map((r) => ({ ...r, ts }));
  equal(next(of("ruth", 2, 1)), "continue ruth 3:1");
  equal(next([...of("ruth", 3, 1), ...of("ruth", 4, 2)]), "continue ruth 1:1");
  equal(
    next([
      ...of("ruth", 1, 1),
      ...of("ruth", 2, 2),
      ...of("ruth", 3, 3),
      ...of("ruth", 4, 4),
    ]),
    "continue john 1:1",
  );
});

test("a book taken up again goes on in the chapter typed last there, whatever was finished since", () => {
  const john = [row("john", 1, 1, BSB, 1), row("john", 5, 1, BSB, 2)];
  const jude = everyVerse(BSB)
    .filter((r) => r.book === "jude")
    .map((r) => ({ ...r, ts: 3 }));
  equal(next(john), "continue john 5:2");
  equal(next([...john, ...jude]), "continue john 5:2");
});

test("a verse the active translation leaves out does not say where Continue goes", () => {
  const rows = [row("john", 1, 1), row("john", 5, 4, KJV, 2)];
  equal(typed(rows, BSB), 1);
  equal(next(rows), "continue john 1:2");
  equal(next(rows, KJV), "continue john 5:1");
  // Nothing typed that counts: the counter is at 0, and the challenge is not begun.
  equal(typed(rows.slice(1), BSB), 0);
  equal(next(rows.slice(1)), "start john 1:1");
});

test("the order of the rows never changes where Continue goes", () => {
  // The database gives rows in no order, the browser in its key's: three typed at one time must not depend on it.
  const same = [row("john", 1, 1), row("john", 5, 1), row("acts", 2, 1)];
  for (const [a, b, c] of [
    [0, 1, 2],
    [0, 2, 1],
    [1, 0, 2],
    [1, 2, 0],
    [2, 0, 1],
    [2, 1, 0],
  ]) {
    equal(next([same[a], same[b], same[c]]), "continue john 5:2");
  }
});

test("the counter that lead-counter-fits measures in Chrome is the one the pages draw", () => {
  const lead = (rows: readonly VerseRow[], pack: Pack) => {
    const view = {
      count: countBible(rows, pack),
      next: findNextVerse(rows, pack),
      pending: false,
    };
    return renderToStaticMarkup(createElement(BibleCounter, { view })).replace(
      / data-[a-z]+="[^"]*"/g,
      "",
    );
  };
  equal(lead(newPersonRows(), BSB), leadCounters["a new person"]);
  equal(lead(fortyDaysRows(), BSB), leadCounters["40 days in"]);
  equal(lead(everyVerse(KJV), KJV), leadCounters["all of KJV"]);
});
