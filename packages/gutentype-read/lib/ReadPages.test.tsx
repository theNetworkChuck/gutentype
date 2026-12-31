/*
 * The Read pages rendered in jsdom on Keybr's own providers: the book list (ISC-13), a chapter typed verse by verse
 * through Keybr's TextArea with the row recorded on the last key (ISC-14, ISC-15), resume on the next untyped verse
 * (ISC-16), omitted verses (ISC-14), done marks as a glyph plus a word (ISC-17, ISC-5), rolled-up stats (ISC-59),
 * the share page (ISC-18) and the Learn offer (ISC-38). Real-browser checks still follow at integration.
 */
import { afterEach, beforeEach, test } from "node:test";
import { loadBook, Pack, translationLabel } from "@gutentype/content";
import { BandProvider, BandSlot } from "@gutentype/ink";
import { FakeIntlProvider } from "@keybr/intl";
import { FakeSettingsContext } from "@keybr/settings";
import {
  act,
  cleanup,
  fireEvent,
  render,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { equal, includes, isNotNull, isNull, isTrue } from "rich-assert";
import { NextVerseOffer } from "./pages/NextVerseOffer.tsx";
import { ReadBookPage } from "./pages/ReadBookPage.tsx";
import { ReadChapterPage } from "./pages/ReadChapterPage.tsx";
import { ReadIndexPage } from "./pages/ReadIndexPage.tsx";
import { SharePage } from "./pages/SharePage.tsx";
import { IdbReadRows } from "./progress/local.ts";
import { type VerseRow } from "./progress/rows.ts";
import { readProgress } from "./progress/store.ts";

function app(path: string): ReturnType<typeof render> {
  return render(
    <FakeIntlProvider>
      <FakeSettingsContext>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/" element={<NextVerseOffer />} />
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

const row = (chapter: number, verse: number, speed = 250): VerseRow => ({
  pack: "bsb",
  book: "john",
  chapter,
  verse,
  speed,
  accuracy: 0.98,
  ts: Date.now(),
});

let saved: typeof fetch;

test.before(async () => {
  await new IdbReadRows().clear();
});

beforeEach(async () => {
  await readProgress.load("bsb");
  await readProgress.load("kjv");
  saved = globalThis.fetch;
  globalThis.fetch = (async () => new Response(null, { status: 204 })) as any;
});

afterEach(async () => {
  cleanup();
  await readProgress.settled();
  globalThis.fetch = saved;
});

test("/read shows Old and New Testament shelves in Bible order with John in the top card", async () => {
  const r = app("/read");
  const ot = r.getByRole("list", { name: "Old Testament" });
  const nt = r.getByRole("list", { name: "New Testament" });
  const otItems = within(ot).getAllByRole("listitem");
  const ntItems = within(nt).getAllByRole("listitem");
  equal(otItems.length, 39);
  equal(ntItems.length, 27);
  equal(otItems.length + ntItems.length, Pack.BSB.info.books.length);
  includes(otItems[0].textContent!, "Genesis");
  includes(otItems[0].textContent!, "0 of 50");
  includes(ntItems[0].textContent!, "Matthew");
  // A book of one chapter has a chapter, not chapters.
  equal(
    r.container.querySelector('[data-gt-book="jude"] small')!.textContent,
    "0 of 1 chapter done0 of 25 verses typed",
  );
  const keep = r.container.querySelector(".gt-keep")!;
  isNotNull(keep);
  includes(keep.textContent!, "John");
  await waitFor(() => includes(keep.textContent!, "Start at John 1:1"));
  includes(keep.textContent!, "0 of 21 chapters done");
});

test("/read renders translation label and page aside inside BandProvider + BandSlot", () => {
  const r = render(
    <FakeIntlProvider>
      <FakeSettingsContext>
        <MemoryRouter initialEntries={["/read"]}>
          <BandProvider>
            <header className="gt-band">
              <p className="gt-kicker">{translationLabel(Pack.BSB)}</p>
              <BandSlot />
            </header>
            <ReadIndexPage />
          </BandProvider>
        </MemoryRouter>
      </FakeSettingsContext>
    </FakeIntlProvider>,
  );
  const band = r.container.querySelector(".gt-band")!;
  includes(band.textContent!, "Berean Standard Bible (BSB)");
  includes(band.textContent!, "Type a book of the Bible verse by verse.");
});

test("a chapter is typed verse by verse; the last key records the row and moves on", async () => {
  const r = app("/read/john/1");
  const box = await r.findByRole("textbox", { name: "Verse" });
  const active = r.container.querySelector("[data-gt-active-verse]")!;
  equal(active.getAttribute("data-gt-active-verse"), "1");
  includes(active.textContent!, "John 1:1 · You are here");
  isNull(active.querySelector(".gt-type__foot"));

  // The other verses are listed with their numbers, as stored.
  const john = await loadBook(Pack.BSB, "john");
  const v2 = r.container.querySelector('[data-gt-verse="2"]')!;
  includes(v2.textContent!, "2");
  includes(v2.textContent!, john.chapters[0][1]);

  // No clock anywhere on the page.
  isNull(r.container.querySelector('[role="timer"]'));
  equal(
    /\d+:\d{2}(?!\d)/.test(
      r.container.textContent!.replace(/John \d+:\d+/g, ""),
    ),
    false,
  );

  const text = john.chapters[0][0];
  let t = 1000;
  for (const char of text) {
    t += 90;
    act(() => {
      fireEvent(
        box,
        new InputEvent("input", { inputType: "insertText", data: char }),
      );
    });
  }
  const rows = readProgress.rows("bsb").filter((x) => x.book === "john");
  equal(rows.length, 1);
  equal(rows[0].verse, 1);
  isTrue(rows[0].accuracy === 1);

  // Verse 1 now shows as typed (a tick symbol and its rate) and verse 2 is being typed.
  await waitFor(() => {
    equal(
      r.container
        .querySelector("[data-gt-active-verse]")!
        .getAttribute("data-gt-active-verse"),
      "2",
    );
  });
  const v1 = r.container.querySelector('[data-gt-verse="1"]')!;
  equal(v1.getAttribute("data-gt-state"), "typed");
  isNotNull(v1.querySelector('[data-gt-mark="done"] [data-sym="tick"]'));
  includes(v1.textContent!, "a minute · 100.0%");
  includes(r.container.textContent!, "1 of 51 verses typed");

  // On /read, John now shows partial progress with the half symbol.
  cleanup();
  const idx = app("/read");
  const johnTile = idx.container.querySelector('[data-gt-book="john"]')!;
  equal(johnTile.querySelector("a")!.getAttribute("data-state"), "work");
  isNotNull(
    johnTile.querySelector('[data-gt-mark="partial"] [data-sym="half"]'),
  );
  // And says so in words: the symbol is not read out.
  includes(johnTile.textContent!, "0 of 21 chapters done, in progress");
  equal(
    idx.container
      .querySelector('[data-gt-book="genesis"]')!
      .textContent!.includes("in progress"),
    false,
  );
});

test("returning to a chapter puts the cursor on the next untyped verse", async () => {
  for (const v of [2, 3]) readProgress.record(row(1, v));
  const r = app("/read/john/1");
  await r.findByRole("textbox", { name: "Verse" });
  equal(
    r.container
      .querySelector("[data-gt-active-verse]")!
      .getAttribute("data-gt-active-verse"),
    "4",
  );
});

test("an omitted verse is shown as not in this translation and skipped", async () => {
  for (const v of [1, 2, 3]) readProgress.record(row(5, v));
  const r = app("/read/john/5");
  await r.findByRole("textbox", { name: "Verse" });
  const v4 = r.container.querySelector('[data-gt-verse="4"]')!;
  equal(v4.getAttribute("data-gt-state"), "omitted");
  includes(v4.textContent!, "Not in this translation");
  isNull(v4.querySelector("button"));
  equal(
    r.container
      .querySelector("[data-gt-active-verse]")!
      .getAttribute("data-gt-active-verse"),
    "5",
  );
});

test("a completed chapter shows as done on the book page, with the book's speed and accuracy", async () => {
  const count = Pack.BSB.book("john")!.chapters[0];
  for (let v = 1; v <= count; v++) readProgress.record(row(1, v, 300));
  const r = app("/read/john");
  const chapters = r.getByRole("list", { name: "Chapters" });
  const items = within(chapters).getAllByRole("listitem");
  const first = items[0];
  equal(first.getAttribute("data-gt-done"), "true");
  isNotNull(first.querySelector('[data-gt-mark="done"] [data-sym="tick"]'));
  includes(first.textContent!, "Done");
  const second = items[1];
  includes(second.textContent!, "25 verses");
  // Chapter 5 has 3 verses typed from the earlier omitted-verse test -> partial with half symbol.
  const fifth = items[4];
  isNotNull(fifth.querySelector('[data-gt-mark="partial"] [data-sym="half"]'));
  isNull(r.container.querySelector(".gt-strip"));
  equal(r.container.querySelectorAll(".gt-readout").length, 2);
  includes(r.container.textContent!, "1 of 21 chapters done");
  includes(r.container.textContent!, "Words a minute");
  includes(r.container.textContent!, "59.4");
  includes(r.container.textContent!, "Accuracy");
  includes(r.container.textContent!, "98%");

  // The chapter page agrees, and offers the next chapter.
  cleanup();
  const c = app("/read/john/1");
  await waitFor(() => isNotNull(c.queryByRole("status")));
  includes(c.getByRole("status").textContent!, "John 1 is done.");
  isNull(c.container.querySelector("[data-gt-active-verse]"));
});

test("the share page shows the card from the URL's fields, or says the link is incomplete", () => {
  const r = app("/share?pack=bsb&book=john&wpm=61&acc=97&date=2026-11-02");
  const card = r.getByRole("region", { name: "Book finished" });
  includes(card.textContent!, "John");
  includes(card.textContent!, "Berean Standard Bible (BSB)");
  includes(card.textContent!, "61 wpm");
  includes(card.textContent!, "97% accuracy");
  includes(card.textContent!, "November 2, 2026");
  isNotNull(r.getByRole("button", { name: "Download the card" }));
  isNotNull(r.getByRole("button", { name: "Copy the link" }));
  const next = r.getByRole("link", { name: "Pick the next book" });
  equal(next.getAttribute("href"), "/read");
  isNull(r.queryByRole("link", { name: "Type a book" }));
  cleanup();
  const bad = app("/share?pack=bsb&book=john");
  includes(bad.container.textContent!, "missing something");
  isNotNull(bad.getByRole("link", { name: "Type a book" }));
});

test("Learn's offer links to the next untyped verse of John", async () => {
  const r = app("/");
  const link = await r.findByRole("link");
  includes(link.textContent!, "Next verse to type: John 2:1");
  equal(link.getAttribute("href"), "/read/john/2?verse=1");
});

/*
 * One box for a whole chapter: when it goes away, a phone closes its keyboard. 2 John is nobody else's book here.
 */

type Screen = ReturnType<typeof app>;

const activeVerse = (r: Screen): string | null =>
  r.container
    .querySelector("[data-gt-active-verse]")
    ?.getAttribute("data-gt-active-verse") ?? null;

/** Keystrokes 90 ms apart, each later than any before it. */
let clock = 1_000_000;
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

/** The letters of the verse on the screen that carry any mark, right or wrong. */
const marked = (r: Screen): string =>
  [...r.container.querySelectorAll("[data-gt-active-verse] [dir] span")]
    .filter((e) =>
      /--textinput--(hit|miss)/.test(e.getAttribute("style") ?? ""),
    )
    .map((e) => e.textContent)
    .join("");

const verseLength = (r: Screen): number =>
  r.container.querySelector("[data-gt-active-verse] [dir]")!.textContent!
    .length;

const missed = (r: Screen): boolean =>
  r.container.querySelector("[data-gt-miss]") != null;

const rowsOf2John = (): VerseRow[] =>
  readProgress.rows("bsb").filter((x) => x.book === "2-john");

test("the box stays from one verse to the next, and the next verse starts clean", async () => {
  const [[one, two]] = (await loadBook(Pack.BSB, "2-john")).chapters;
  const r = app("/read/2-john/1");
  const box = await r.findByRole("textbox", { name: "Verse" });
  act(() => {
    box.focus();
  });
  let blurs = 0;
  box.addEventListener("blur", () => {
    blurs += 1;
  });

  type(box, one.slice(0, -1));
  type(box, "#"); // The wrong key, on the very last letter.
  isTrue(missed(r));
  isTrue(marked(r).length > 0);
  type(box, one.slice(-1));

  equal(activeVerse(r), "2");
  isTrue(r.getByRole("textbox", { name: "Verse" }) === box);
  isTrue(document.activeElement === box);
  equal(blurs, 0);
  equal(verseLength(r), two.length);
  equal(marked(r), "");
  equal(missed(r), false);

  equal(rowsOf2John().length, 1);
  equal(rowsOf2John()[0].verse, 1);
  isTrue(rowsOf2John()[0].accuracy < 1);

  // The second verse goes into the same box, and its numbers are its own.
  type(box, two);
  equal(activeVerse(r), "3");
  isTrue(document.activeElement === box);
  const second = rowsOf2John().find(({ verse }) => verse === 2)!;
  equal(second.accuracy, 1);
  isTrue(Math.abs(second.speed - 60_000 / 90) < 20);
});

test("a verse picked by its number starts clean in the same box", async () => {
  const [verses] = (await loadBook(Pack.BSB, "2-john")).chapters;
  const r = app("/read/2-john/1");
  const box = await r.findByRole("textbox", { name: "Verse" });
  equal(activeVerse(r), "3");
  type(box, verses[2].slice(0, 5));
  type(box, "#");
  equal(marked(r).length, 5);
  isTrue(missed(r));

  act(() => {
    fireEvent.click(r.getByRole("button", { name: "Type verse 7" }));
  });
  equal(activeVerse(r), "7");
  isTrue(r.getByRole("textbox", { name: "Verse" }) === box);
  isTrue(document.activeElement === box);
  equal(marked(r), "");
  equal(missed(r), false);
  equal(verseLength(r), verses[6].length);

  // What was typed of verse 3 is gone, and was not saved.
  act(() => {
    fireEvent.click(r.getByRole("button", { name: "Type verse 3" }));
  });
  equal(activeVerse(r), "3");
  equal(marked(r), "");
  equal(rowsOf2John().length, 2);
});

test("the box steps over a verse the translation leaves out", async () => {
  const john = await loadBook(Pack.BSB, "john");
  const r = app("/read/john/5");
  await r.findByRole("textbox", { name: "Verse" });
  act(() => {
    fireEvent.click(r.getByRole("button", { name: "Type verse 3" }));
  });
  equal(activeVerse(r), "3");
  const box = r.getByRole("textbox", { name: "Verse" });
  type(box, john.chapters[4][2]);
  equal(activeVerse(r), "5");
  isTrue(r.getByRole("textbox", { name: "Verse" }) === box);
  isTrue(document.activeElement === box);
});

test("the last verse takes the box away, and picking a verse brings one back", async () => {
  const [verses] = (await loadBook(Pack.BSB, "2-john")).chapters;
  for (let v = 3; v < verses.length; v++) {
    readProgress.record({ ...row(1, v), book: "2-john" });
  }
  const r = app("/read/2-john/1");
  const box = await r.findByRole("textbox", { name: "Verse" });
  equal(activeVerse(r), String(verses.length));
  type(box, verses.at(-1)!);
  includes(r.getByRole("status").textContent!, "2 John 1 is done.");
  isNull(r.queryByRole("textbox", { name: "Verse" }));
  equal(rowsOf2John().length, verses.length);

  act(() => {
    fireEvent.click(r.getByRole("button", { name: "Type verse 1" }));
  });
  equal(activeVerse(r), "1");
  equal(marked(r), "");
  isNotNull(r.getByRole("textbox", { name: "Verse" }));
});

test("the top card offers a book with verses left to type", ({ mock }) => {
  const { books } = Pack.BSB.info;
  /** Every verse of a book, or all but the last few, typed at a time of its own. */
  const typed = (id: string, ts: number, left = 0): VerseRow[] => {
    const verses = Pack.BSB.book(id)!.chapters.flatMap((count, c) =>
      Array.from({ length: count }, (_, v) => row(c + 1, v + 1)),
    );
    return verses
      .slice(0, verses.length - left)
      .map((verse) => ({ ...verse, book: id, ts }));
  };
  const card = (...rows: readonly VerseRow[][]) => {
    cleanup();
    mock.restoreAll();
    const view = { rows: rows.flat(), loading: false };
    mock.method(readProgress, "view", () => view);
    const keep = app("/read").container.querySelector(".gt-keep")!;
    return {
      label: keep.querySelector(".gt-label")!.textContent,
      name: keep.querySelector("h2")!.textContent,
      text: keep.textContent!,
      link: keep.querySelector("a")?.textContent,
      href: keep.querySelector("a")?.getAttribute("href"),
    };
  };

  // Nobody has typed a thing, or only finished another book: John.
  for (const rows of [[], typed("ruth", 1)]) {
    const first = card(rows);
    equal(first.label, "Featured");
    equal(first.link, `${rows.length > 0 ? "Continue" : "Start"} at John 1:1`);
  }

  // Finished John, and nothing is under way: on to the book after the one finished last.
  const next = card(typed("2-john", 1), typed("john", 2));
  equal(next.label, "Next book");
  equal(next.name, "Acts");
  includes(next.text, "0 of 28 chapters done");
  equal(next.link, "Continue at Acts 1:1");
  equal(next.href, "/read/acts/1?verse=1");
  equal(card(typed("john", 1), typed("2-john", 2)).name, "3 John");
  equal(card(typed("john", 1), typed("revelation", 2)).name, "Genesis");

  // A book under way comes first, whatever was finished since.
  const going = card(typed("john", 1), typed("ruth", 2, 1), typed("jude", 3));
  equal(going.label, "Keep going");
  equal(going.name, "Ruth");
  equal(going.link, "Continue at Ruth 4:22");

  // With every book finished there is nothing to go on with.
  const done = card(...books.map(({ id }, i) => typed(id, i + 1)));
  equal(done.label, "Finished");
  equal(done.name, "Every book");
  includes(done.text, "66 of 66 books done");
  equal(done.link, undefined);
});

test.after(async () => {
  await readProgress.settled();
  await new IdbReadRows().clear();
});
