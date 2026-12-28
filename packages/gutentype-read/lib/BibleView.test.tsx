/*
 * The whole-Bible counter on the Read pages: the number and its parts (ISC-99, ISC-108), Continue and the verse it opens
 * (ISC-102), and the finished-book card's standing (ISC-109). Verses typed in both translations.
 */
import { afterEach, beforeEach, test } from "node:test";
import { countBible, writeStrip } from "@gutentype/challenge";
import { fortyDaysRows } from "@gutentype/challenge/lib/fixtures.ts";
import { loadBook, Pack } from "@gutentype/content";
import { FakeIntlProvider } from "@keybr/intl";
import { FakeSettingsContext } from "@keybr/settings";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { type InitialEntry, MemoryRouter, Route, Routes } from "react-router";
import { deepEqual, equal, includes, isNull } from "rich-assert";
import { ReadBookPage } from "./pages/ReadBookPage.tsx";
import { ReadChapterPage } from "./pages/ReadChapterPage.tsx";
import { ReadIndexPage } from "./pages/ReadIndexPage.tsx";
import { SharePage } from "./pages/SharePage.tsx";
import { IdbReadRows } from "./progress/local.ts";
import { type VerseRow } from "./progress/rows.ts";
import { readProgress } from "./progress/store.ts";

function app(entry: InitialEntry): ReturnType<typeof render> {
  return render(
    <FakeIntlProvider>
      <FakeSettingsContext>
        <MemoryRouter initialEntries={[entry]}>
          <Routes>
            <Route path="/read" element={<ReadIndexPage />} />
            <Route path="/read/:book" element={<ReadBookPage />} />
            <Route path="/read/:book/:chapter" element={<ReadChapterPage />} />
            <Route path="/share" element={<SharePage />} />
          </Routes>
        </MemoryRouter>
      </FakeSettingsContext>
    </FakeIntlProvider>,
  );
}

type Screen = ReturnType<typeof app>;

const find = (r: Screen, selector: string): HTMLElement =>
  r.container.querySelector<HTMLElement>(selector)!;

const activeVerse = (r: Screen): string | undefined =>
  find(r, "[data-gt-active-verse]")?.dataset.gtActiveVerse;

/** The counter on a page: the readout on `/read`, the line of words on a book and a chapter. */
const typedOn = (r: Screen): number =>
  Number(
    find(r, '[data-gt="bible-counter"], [data-gt="bible-standing"]').dataset
      .typed,
  );

/** How many of the strip's 66 books are in one state. */
const marked = (r: Screen, state: string): number =>
  r.container.querySelectorAll(
    `[data-gt="bible-strip"] [data-state="${state}"]`,
  ).length;

const row = (pack: string, verse: number, ts: number): VerseRow => ({
  pack,
  book: "john",
  chapter: 1,
  verse,
  speed: 250,
  accuracy: 0.98,
  ts,
});

let clock = 1000;
function type(box: Element, text: string): void {
  for (const char of text) {
    clock += 90;
    const event = new InputEvent("input", {
      inputType: "insertText",
      data: char,
    });
    Object.defineProperty(event, "timeStamp", { value: clock });
    act(() => {
      fireEvent(box, event);
    });
  }
}

let saved: typeof fetch;

test.before(async () => {
  await new IdbReadRows().clear();
  await readProgress.load("bsb");
  await readProgress.load("kjv");
});

beforeEach(() => {
  saved = globalThis.fetch;
  globalThis.fetch = (async () => new Response(null, { status: 204 })) as any;
});

afterEach(async () => {
  cleanup();
  await readProgress.settled();
  globalThis.fetch = saved;
});

test("a new person sees nothing typed and Start at John 1:1", () => {
  const r = app("/read");
  equal(typedOn(r), 0);
  equal(find(r, '[data-gt="bible-counter"]').dataset.total, "31086");
  const go = find(r, '[data-gt="continue"]');
  equal(go.textContent, "Start at John 1:1");
  equal(go.getAttribute("href"), "/read/john/1?verse=1");
});

test("Continue opens the verse it names, past verses typed in the other translation", async () => {
  for (const v of [1, 2, 3]) readProgress.record(row("kjv", v, v));
  const r = app("/read");
  equal(typedOn(r), 3);
  const go = find(r, '[data-gt="continue"]');
  equal(go.textContent, "Continue at John 1:4");
  includes(
    find(r, ".gt-keep").textContent!,
    "3 of 51 verses typed in chapter 1",
  );
  act(() => {
    fireEvent.click(go);
  });
  const box = await r.findByRole("textbox", { name: "Verse" });
  equal(activeVerse(r), "4");

  // A verse typed for the first time adds exactly one.
  const [verses] = (await loadBook(Pack.BSB, "john")).chapters;
  equal(typedOn(r), 3);
  type(box, verses[3]);
  equal(activeVerse(r), "5");
  equal(typedOn(r), 4);

  // Typed again, or for the first time in this translation only, it adds nothing.
  for (const v of [4, 1]) {
    act(() => {
      fireEvent.click(r.getByRole("button", { name: `Type verse ${v}` }));
    });
    equal(activeVerse(r), String(v));
    type(box, verses[v - 1]);
    equal(typedOn(r), 4);
  }
  cleanup();
  equal(typedOn(app("/read")), 4);
});

test("the address alone opens the verse it names, and steps over one typed since", async () => {
  for (const [query, opens] of [
    ["?verse=4", "5"], // Typed.
    ["?verse=7", "7"],
    ["?verse=51", "51"],
    ["?verse=52", "5"], // No such verse: the first one open.
    ["?verse=x", "5"],
    ["", "5"], // An older link, to the chapter.
  ] as const) {
    const r = app(`/read/john/1${query}`);
    await r.findByRole("textbox", { name: "Verse" });
    equal(activeVerse(r), opens);
    cleanup();
  }
});

test("every book shows its verses in Bible order, and the parts sum to the whole", ({
  mock,
}) => {
  const rows = fortyDaysRows();
  const views = new Map(
    [...Pack.ALL].map(({ id }) => [
      id,
      { rows: rows.filter(({ pack }) => pack === id), loading: false },
    ]),
  );
  mock.method(readProgress, "view", (id: string) => views.get(id)!);
  const r = app("/read");
  equal(typedOn(r), 1872);
  const tiles = [
    ...r.container.querySelectorAll<HTMLElement>("[data-gt-book]"),
  ];
  deepEqual(
    tiles.map((e) => e.dataset.gtBook),
    Pack.BSB.info.books.map(({ id }) => id),
  );
  const numbers = tiles.map((e) =>
    e
      .querySelector('[data-gt="book-verses"]')!
      .textContent!.replaceAll(",", "")
      .match(/\d+/g)!
      .map(Number),
  );
  const sum = (i: number, from = 0, to = 66) =>
    numbers
      .slice(from, to)
      .reduce((n, pair) => n + pair[i], 0)
      .toLocaleString("en-US");
  equal(sum(0), "1,872");
  equal(sum(1), "31,086");
  for (const [id, from, to] of [
    ["old", 0, 39],
    ["new", 39, 66],
  ] as const) {
    includes(
      find(r, `[data-gt-testament="${id}"] .gt-label`).textContent!,
      `${sum(0, from, to)} of ${sum(1, from, to)} verses typed`,
    );
  }

  // Ruth was typed in the KJV: finished for the counter.
  equal(find(r, '[data-gt-book="ruth"] a').dataset.state, "done");
  includes(find(r, '[data-gt-book="ruth"]').textContent!, "4 of 4 chapters");
  includes(find(r, ".gt-keep").textContent!, "Continue at Genesis 13:11");
  cleanup();

  // Its page: the counter's numbers, and what this translation has.
  const ruth = app("/read/ruth");
  equal(typedOn(ruth), 1872);
  includes(ruth.container.textContent!, "85 of 85 verses typed");
  includes(ruth.container.textContent!, "0 of 85 verses typed in the BSB");
  cleanup();

  // A book finished in this translation: the card has the standing and the strip, and so does its link.
  const john = app("/read/john");
  equal(
    find(john, '[data-gt="share-standing"]').textContent,
    "5 of 66 books · 1,872 of 31,086 verses",
  );
  equal(marked(john, "done"), 5);
  equal(find(john, ".gt-share [data-here]").dataset.book, "john");
  includes(
    find(john, "input").getAttribute("value")!,
    `&typed=1872&total=31086&books=${writeStrip(countBible(fortyDaysRows(), Pack.BSB).books)}`,
  );
});

test("a book typed in the other translation goes on where Read does, and its chapters say so", ({
  mock,
}) => {
  const viewsOf = (rows: readonly VerseRow[]) =>
    new Map(
      [...Pack.ALL].map(({ id }) => [
        id,
        { rows: rows.filter(({ pack }) => pack === id), loading: false },
      ]),
    );
  let views = viewsOf(
    [1, 2, 3].map((v) => ({ ...row("kjv", v, v), chapter: 5 })),
  );
  mock.method(readProgress, "view", (id: string) => views.get(id)!);
  const go = "Continue at John 5:5"; // The BSB leaves out John 5:4.
  equal(find(app("/read"), '[data-gt="continue"]').textContent, go);
  cleanup();

  const r = app("/read/john");
  includes(r.container.textContent!, "3 of 878 verses typed");
  equal(find(r, '[data-gt-chapter="5"] a').dataset.state, "work");
  includes(find(r, '[data-gt-chapter="5"]').textContent!, "3 of 46 verses");
  includes(find(r, ".gt-row").textContent!, "50.0");
  equal(
    r.getByRole("link", { name: go }).getAttribute("href"),
    "/read/john/5?verse=5",
  );
  cleanup();

  // Finished in the other translation: every chapter done, and nothing to start.
  views = viewsOf(fortyDaysRows());
  const ruth = app("/read/ruth");
  equal(ruth.container.querySelectorAll('[data-gt-done="true"]').length, 4);
  isNull(ruth.queryByRole("link", { name: "Start Ruth" }));
  cleanup();

  // A book not typed at all.
  equal(
    app("/read/luke")
      .getByRole("link", { name: "Start Luke" })
      .getAttribute("href"),
    "/read/luke/1?verse=1",
  );
});

test("Read shows all 66 books in one line under the counter", ({ mock }) => {
  let rows: readonly VerseRow[] = fortyDaysRows();
  let loading = false;
  const views = new Map<string, ReturnType<typeof readProgress.view>>();
  mock.method(readProgress, "view", (id: string) => {
    if (!views.has(id)) {
      views.set(id, { rows: rows.filter(({ pack }) => pack === id), loading });
    }
    return views.get(id)!;
  });
  const typed = app("/read");
  const strip = find(typed, '.gt-tally [data-gt="bible-strip"]');
  equal(
    strip.getAttribute("aria-label"),
    "5 of 66 books finished, 4 in progress",
  );
  deepEqual([marked(typed, "done"), marked(typed, "work")], [5, 4]);
  isNull(strip.querySelector("[data-here]"));
  cleanup();
  views.clear();
  [rows, loading] = [[], true];
  equal(marked(app("/read"), "wait"), 66);
});

test("the share page shows the strip a link carries, and drops one that is not real", () => {
  const link =
    "/share?pack=bsb&book=john&wpm=61&acc=97&date=2026-11-02&typed=1872&total=31086";
  const code = writeStrip(countBible(fortyDaysRows(), Pack.BSB).books);
  const now = app(`${link}&books=${code}`);
  equal(
    find(now, '[data-gt="share-standing"]').textContent,
    "5 of 66 books · 1,872 of 31,086 verses",
  );
  deepEqual([marked(now, "done"), marked(now, "work")], [5, 4]);
  equal(find(now, ".gt-share [data-here]").dataset.book, "john");
  includes(
    find(now, '[data-gt="share-words"]').textContent!,
    " · 5 of 66 books · 1,872 of 31,086 verses",
  );
  cleanup();
  const broken = app(`${link}&books=${code.slice(1)}`);
  includes(find(broken, '[data-gt="share-card"]').textContent!, "61 wpm");
  isNull(find(broken, '[data-gt="bible-strip"]'));
});

test("until every source has answered, /read and a book page show no number, no mark and no next verse", ({
  mock,
}) => {
  const rows = fortyDaysRows();
  let views = new Map<string, ReturnType<typeof readProgress.view>>();
  const set = (bsb: object, kjv: object) => {
    const view = (id: string, more: object) => ({
      rows: rows.filter(({ pack }) => pack === id),
      loading: false,
      ...more,
    });
    views = new Map([
      ["bsb", view("bsb", bsb)],
      ["kjv", view("kjv", kjv)],
    ]);
  };
  mock.method(readProgress, "view", (id: string) => views.get(id)!);
  const retry = mock.method(readProgress, "retry", () => {});
  for (const [bsb, kjv, words] of [
    [{ loading: true }, { loading: true }, "Counting verses"],
    [{}, { loading: true }, "Counting verses"],
    [{ failed: true }, {}, "Not loaded"],
  ] as const) {
    for (const [path, tiles] of [
      ["/read", 66],
      ["/read/john", 21], // Finished: its card has the whole Bible's count.
      ["/read/genesis", 50],
    ] as const) {
      set(bsb, kjv);
      const r = app(path);
      const said = r.container.textContent!;
      includes(said, words);
      isNull(/\d of |\d verses|Start |Continue|Finished ·/.exec(said));
      equal(
        r.container.querySelectorAll(':not(i)[data-state="wait"]').length,
        tiles,
        path,
      );
      equal(
        r.container.querySelectorAll('.gt-ribbon [data-state="wait"]').length,
        path === "/read" ? 66 : 0,
      );
      isNull(find(r, "[data-gt-mark]"));
      equal(find(r, '[data-gt="continue"]').textContent, "All books");
      const failed = r.queryAllByRole("button", { name: "Try again" });
      equal(failed.length, words === "Not loaded" ? 1 : 0);
      if (failed.length > 0) {
        fireEvent.click(failed[0]);
      }
      cleanup();
    }
  }
  equal(retry.mock.callCount(), 3);
});

test("the share page shows the standing, and an older link's card without it", () => {
  const old = "/share?pack=bsb&book=john&wpm=61&acc=97&date=2026-11-02";
  const now = app(`${old}&typed=1872&total=31086`);
  equal(
    find(now, '[data-gt="share-standing"]').textContent,
    "1,872 of 31,086 verses of the Bible typed",
  );
  // The card shrinks with a phone's screen; the words under it stay the page's own size.
  equal(
    find(now, '[data-gt="share-words"]').textContent,
    "John · 61 wpm · 97% accuracy · November 2, 2026 · 1,872 of 31,086 verses of the Bible typed",
  );
  cleanup();
  const before = app(old);
  equal(
    find(before, '[data-gt="share-words"]').textContent,
    "John · 61 wpm · 97% accuracy · November 2, 2026",
  );
  includes(find(before, '[data-gt="share-card"]').textContent!, "61 wpm");
  isNull(find(before, '[data-gt="share-standing"]'));
  isNull(find(before, '[data-gt="bible-strip"]'));
});

test.after(async () => {
  await readProgress.settled();
  await new IdbReadRows().clear();
});
