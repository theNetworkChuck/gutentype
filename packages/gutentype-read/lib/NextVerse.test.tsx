/*
 * One next verse (ISC-102): `/read`, a book's page and the chapter page name and open the same one, whichever
 * translations it was typed in, and typing on from there never walks into a verse already typed.
 */
import { afterEach, beforeEach, test } from "node:test";
import { loadBook, Pack } from "@gutentype/content";
import { FakeIntlProvider } from "@keybr/intl";
import { FakeSettingsContext } from "@keybr/settings";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { deepEqual, equal, includes, isNotNull, isNull } from "rich-assert";
import { NextVerseOffer } from "./pages/NextVerseOffer.tsx";
import { ReadBookPage } from "./pages/ReadBookPage.tsx";
import { ReadChapterPage } from "./pages/ReadChapterPage.tsx";
import { ReadIndexPage } from "./pages/ReadIndexPage.tsx";
import { IdbReadRows } from "./progress/local.ts";
import { type VerseRow } from "./progress/rows.ts";
import { readProgress } from "./progress/store.ts";

const { BSB, KJV } = Pack;

function app(path: string): ReturnType<typeof render> {
  return render(
    <FakeIntlProvider>
      <FakeSettingsContext>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/learn" element={<NextVerseOffer />} />
            <Route path="/read" element={<ReadIndexPage />} />
            <Route path="/read/:book" element={<ReadBookPage />} />
            <Route path="/read/:book/:chapter" element={<ReadChapterPage />} />
          </Routes>
        </MemoryRouter>
      </FakeSettingsContext>
    </FakeIntlProvider>,
  );
}

type Screen = ReturnType<typeof app>;

const activeVerse = (r: Screen): string | undefined =>
  r.container.querySelector<HTMLElement>("[data-gt-active-verse]")?.dataset
    .gtActiveVerse;

/** The Start or Continue control on a page: its words and its address. */
function control(r: Screen): readonly [string, string] | null {
  const go = r.container.querySelector('[data-gt="continue"]');
  return go && [go.textContent!, go.getAttribute("href")!];
}

const row = (
  pack: Pack,
  book: string,
  chapter: number,
  verse: number,
  ts: number,
): VerseRow => ({
  pack: pack.id,
  book,
  chapter,
  verse,
  speed: 250,
  accuracy: 0.98,
  ts,
});

/** Every verse of a book that a translation has. */
const whole = (pack: Pack, book: string, ts: number): VerseRow[] =>
  pack
    .book(book)!
    .chapters.flatMap((count, c) =>
      Array.from({ length: count }, (_, v) =>
        row(pack, book, c + 1, v + 1, ts),
      ),
    )
    .filter((r) => !pack.isOmitted(r.book, r.chapter, r.verse));

/** A browser that holds these verses and no others. */
function holds(
  mock: { method: (typeof test)["mock"]["method"] },
  rows: readonly VerseRow[],
  loading: readonly Pack[] = [],
): void {
  const views = new Map(
    [...Pack.ALL].map((pack) => [
      pack.id,
      {
        rows: rows.filter((r) => r.pack === pack.id),
        loading: loading.includes(pack),
      },
    ]),
  );
  mock.method(readProgress, "view", (id: string) => views.get(id)!);
  mock.method(readProgress, "rows", (id: string) => views.get(id)!.rows);
}

let clock = 1000;
function type(r: Screen, text: string): void {
  const box = r.getByRole("textbox", { name: "Verse" });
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

test("the chapter page goes by the verses of every translation, on arrival and from verse to verse", async () => {
  for (const v of [1, 3]) readProgress.record(row(KJV, "philemon", 1, v, v));
  deepEqual(control(app("/read")), [
    "Continue at Philemon 1:2",
    "/read/philemon/1?verse=2",
  ]);
  cleanup();

  const [verses] = (await loadBook(BSB, "philemon")).chapters;
  const r = app("/read/philemon/1"); // An older link, without the verse.
  await r.findByRole("textbox", { name: "Verse" });
  equal(activeVerse(r), "2");
  // The other translation's verses are stepped over and not shown as typed in this one; the count says whose it is.
  equal(
    r.container.querySelector<HTMLElement>('[data-gt-verse="3"]')!.dataset
      .gtState,
    "upcoming",
  );
  includes(r.container.textContent!, "0 of 25 verses typed in the BSB");

  type(r, verses[1]);
  equal(activeVerse(r), "4");
  cleanup();
  equal(control(app("/read"))![0], "Continue at Philemon 1:4");
});

test("the chapter page waits for the verses of every translation", async ({
  mock,
}) => {
  const rows = [row(KJV, "philemon", 1, 1, 1)];
  await loadBook(BSB, "philemon");
  holds(mock, rows, [KJV]);
  const r = app("/read/philemon/1");
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
  equal(activeVerse(r), undefined);
  cleanup();
  mock.restoreAll();
  holds(mock, rows);
  const loaded = app("/read/philemon/1");
  await loaded.findByRole("textbox", { name: "Verse" });
  equal(activeVerse(loaded), "2");
});

test("a chapter typed in the other translation is done, and can still be typed in this one", async () => {
  const [verses] = (await loadBook(BSB, "obadiah")).chapters;
  const all = whole(KJV, "obadiah", 10);
  for (const r of all.slice(0, -1)) readProgress.record(r);

  // The last open verse ends the chapter: the cursor does not start over in this translation.
  const r = app("/read/obadiah/1");
  await r.findByRole("textbox", { name: "Verse" });
  equal(activeVerse(r), String(verses.length));
  type(r, verses.at(-1)!);
  equal(activeVerse(r), undefined);
  includes(r.getByRole("status").textContent!, "Obadiah 1 is done.");

  // A verse picked to be typed again goes on with the ones this translation does not have.
  act(() => {
    fireEvent.click(r.getByRole("button", { name: "Type verse 1" }));
  });
  type(r, verses[0]);
  equal(activeVerse(r), "2");
});

test("a finished chapter goes on where the front page does", async ({
  mock,
}) => {
  const jude = whole(BSB, "jude", 3);
  holds(mock, [row(BSB, "john", 5, 1, 1), ...jude]);
  const there = ["Continue at John 5:2", "/read/john/5?verse=2"] as const;
  deepEqual(control(app("/read")), there);
  cleanup();
  const r = app("/read/jude/1");
  includes((await r.findByRole("status")).textContent!, "Jude 1 is done.");
  deepEqual(control(r), there);
});

test("a book's page names the verse the front page names whenever it is in that book", ({
  mock,
}) => {
  const verse = (book: string, chapter: number, v: number, ts: number) =>
    row(BSB, book, chapter, v, ts);
  const states: readonly (readonly [string, readonly VerseRow[], string])[] = [
    ["john", [], "Start at John 1:1"],
    [
      "john",
      [verse("john", 1, 1, 1), verse("john", 5, 1, 2)],
      "Continue at John 5:2",
    ],
    [
      "john",
      [
        verse("john", 1, 1, 1),
        verse("john", 5, 1, 2),
        ...whole(BSB, "jude", 3),
      ],
      "Continue at John 5:2",
    ],
    // Two verses typed at one time, in both orders.
    [
      "john",
      [verse("john", 1, 1, 1), verse("john", 5, 1, 1)],
      "Continue at John 5:2",
    ],
    [
      "john",
      [verse("john", 5, 1, 1), verse("john", 1, 1, 1)],
      "Continue at John 5:2",
    ],
    // A book not started, offered after a finished one.
    ["john", whole(BSB, "jude", 1), "Continue at John 1:1"],
    ["acts", whole(BSB, "john", 1), "Continue at Acts 1:1"],
  ];
  for (const [book, rows, words] of states) {
    holds(mock, rows);
    const front = control(app("/read"));
    cleanup();
    equal(front![0], words);
    deepEqual(control(app(`/read/${book}`)), front);
    cleanup();
    mock.restoreAll();
  }
});

test("a book finished across translations says so, says what the card takes, and goes on", ({
  mock,
}) => {
  const [first, ...rest] = whole(BSB, "jude", 2);
  holds(mock, [
    row(BSB, "john", 1, 1, 1),
    { ...first, pack: KJV.id, ts: 1 },
    ...rest,
  ]);
  const r = app("/read/jude");
  const words = r.getByRole("status").textContent!;
  includes(words, "Jude is finished, across translations.");
  includes(words, "The share card is for a book typed in one translation");
  includes(r.container.textContent!, "24 of 25 verses typed in the BSB");
  deepEqual(control(r), ["Continue at John 1:2", "/read/john/1?verse=2"]);
  isNull(r.container.querySelector('[data-gt="share-card"]'));
  cleanup();

  // All of it in the other translation: the card is there, one switch away.
  mock.restoreAll();
  holds(mock, whole(KJV, "jude", 1));
  const other = app("/read/jude");
  includes(
    other.getByRole("status").textContent!,
    "Jude is finished in the King James Version (KJV). The share card shows when you read in that translation.",
  );
  deepEqual(control(other), ["Continue at John 1:1", "/read/john/1?verse=1"]);
  cleanup();

  // In this translation: the card itself.
  mock.restoreAll();
  holds(mock, whole(BSB, "jude", Date.UTC(2026, 11, 27, 12)));
  const card = app("/read/jude");
  isNotNull(card.container.querySelector('[data-gt="share-card"]'));
  isNull(card.queryByRole("status"));
});

test("Learn's offer names and opens the verse the front page names, whatever was typed", ({
  mock,
}) => {
  const states: readonly (readonly [readonly VerseRow[], string, string])[] = [
    [[], "John 1:1", "/read/john/1?verse=1"],
    [[row(KJV, "john", 1, 1, 1)], "John 1:2", "/read/john/1?verse=2"],
    // John 2 is open, but the last verse typed is in John 5.
    [
      [1, 2].map((v) => row(BSB, "john", 5, v, v)),
      "John 5:3",
      "/read/john/5?verse=3",
    ],
    // Forty days: John is finished and Genesis is under way.
    [
      [
        ...whole(BSB, "john", 1),
        ...Array.from({ length: 10 }, (_, i) =>
          row(BSB, "genesis", 13, i + 1, 2),
        ),
      ],
      "Genesis 13:11",
      "/read/genesis/13?verse=11",
    ],
  ];
  for (const [rows, verse, address] of states) {
    holds(mock, rows);
    const [words, front] = control(app("/read"))!;
    cleanup();
    includes(words, ` at ${verse}`);
    equal(front, address);
    const link = app("/learn").getByRole("link");
    includes(link.textContent!, `Next verse to type: ${verse}`);
    equal(link.getAttribute("href"), address);
    cleanup();
    mock.restoreAll();
  }
});

test("the average speed and accuracy take a verse once, as the count beside them does", ({
  mock,
}) => {
  const at = (r: VerseRow, wpm: number, accuracy: number): VerseRow => ({
    ...r,
    speed: wpm * 5,
    accuracy,
  });
  const own = [1, 2].map((v) => at(row(BSB, "john", 1, v, v), 60, 0.9));
  const states: readonly (readonly [readonly VerseRow[], string, string])[] = [
    // John 1:1 again in the other translation, and John 5:4, which this one leaves out.
    [
      [
        ...own,
        at(row(KJV, "john", 1, 1, 0), 120, 1),
        at(row(KJV, "john", 5, 4, 1), 120, 1),
      ],
      "60.0",
      "90%",
    ],
    // A verse typed only in the other translation counts, and so do its numbers.
    [[...own, at(row(KJV, "john", 1, 3, 3), 120, 0.96)], "80.0", "92%"],
  ];
  for (const [rows, speed, accuracy] of states) {
    holds(mock, rows);
    for (const path of ["/read/john", "/read"]) {
      const words = app(path).container.textContent!;
      includes(words, `${speed}Words a minute`);
      includes(words, `${accuracy}Accuracy`);
      cleanup();
    }
    mock.restoreAll();
  }
});

/** Jude 1 done for the counter and not in the Berean Standard Bible: what its own page and its book's page say. */
const elsewhere: readonly (readonly [
  rows: readonly VerseRow[],
  own: number,
  line: string,
  mark: string,
])[] = [
  [
    whole(KJV, "jude", 1),
    0,
    "Jude 1 is already typed in the King James Version (KJV) and counts toward the whole Bible.",
    "Done in KJV",
  ],
  [
    [row(KJV, "jude", 1, 1, 1), ...whole(BSB, "jude", 2).slice(1)],
    24,
    "Jude 1 is already typed, across translations, and counts toward the whole Bible.",
    "Done in BSB + KJV",
  ],
];

test("a chapter done in another translation keeps its own count and says where it was typed", async ({
  mock,
}) => {
  await loadBook(BSB, "jude");
  for (const [rows, own, line] of elsewhere) {
    holds(mock, rows);
    const r = app("/read/jude/1");
    isNotNull(await r.findByText(line));
    includes(r.container.textContent!, `${own} of 25 verses typed`);
    // Still said while a verse is typed again.
    act(() => {
      fireEvent.click(r.getByRole("button", { name: "Type verse 1" }));
    });
    isNotNull(r.getByText(line));
    cleanup();
    mock.restoreAll();
  }
  for (const rows of [whole(BSB, "jude", 1), whole(KJV, "jude", 1).slice(1)]) {
    holds(mock, rows);
    const r = app("/read/jude/1");
    await r.findAllByRole("listitem");
    equal(r.queryByText(/already typed/), null);
    cleanup();
    mock.restoreAll();
  }
});

test("a book's page says where a chapter done in another translation was typed", ({
  mock,
}) => {
  const link = (rows: readonly VerseRow[]): HTMLElement => {
    holds(mock, rows);
    return app("/read/jude").container.querySelector<HTMLElement>(
      '[data-gt-chapter="1"] a',
    )!;
  };
  for (const [rows, , line, mark] of elsewhere) {
    const chapter = link(rows);
    equal(chapter.getAttribute("title"), line);
    equal(chapter.querySelector("small")!.textContent, mark);
    cleanup();
    mock.restoreAll();
  }
  const own = link(whole(BSB, "jude", 1));
  equal(own.getAttribute("title"), null);
  equal(own.querySelector("small")!.textContent, "Done");
  cleanup();
  mock.restoreAll();

  // The server's count is shown first, and does not tell in which translation: nothing is said of it.
  mock.method(readProgress, "served", () =>
    JSON.stringify({ pack: BSB.id, typed: { jude: [25] }, next: null }),
  );
  holds(mock, [], [BSB, KJV]);
  const served = app("/read/jude").container.querySelector(
    '[data-gt-chapter="1"] a',
  )!;
  equal(served.getAttribute("title"), null);
  equal(served.querySelector("small")!.textContent, "Done");
});

test.after(async () => {
  await readProgress.settled();
  await new IdbReadRows().clear();
});
