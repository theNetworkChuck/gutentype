/*
 * The front page is the challenge (ISC-98, ISC-102, ISC-135): the first heading, the counter, Start or Continue, the 66
 * books and the way to Learn, for a new person and for one 40 days in, on a phone and on a desktop.
 */
import { afterEach, test } from "node:test";
import {
  type BibleView,
  countBible,
  findNextVerse,
  type TypedVerse,
} from "@gutentype/challenge";
import {
  fortyDaysRows,
  newPersonRows,
} from "@gutentype/challenge/lib/fixtures.ts";
import { Pack } from "@gutentype/content";
import { cleanup, render } from "@testing-library/react";
import { Route, Routes, useLocation } from "react-router";
import { deepEqual, equal, isFalse, isNull, isTrue } from "rich-assert";
import { GutentypeHome, GutentypeLayout, HomeView } from "./index.ts";
import { TestProviders } from "./providers.test-helper.tsx";

afterEach(cleanup);

const viewOf = (
  rows: readonly TypedVerse[],
  pack = Pack.BSB,
  pending = false,
): BibleView => ({
  count: countBible(rows, pack),
  next: findNextVerse(rows, pack),
  pending,
});

function show(view: BibleView) {
  const { container } = render(
    <TestProviders>
      <GutentypeLayout path="/">
        <HomeView view={view} />
      </GutentypeLayout>
    </TestProviders>,
  );
  const main = container.querySelector("main")!;
  return {
    container,
    main,
    one: (selector: string) => main.querySelector<HTMLElement>(selector)!,
    text: main.textContent!.replace(/\s+/g, " "),
  };
}

test("a new person reads the challenge, its size and Start at John 1:1", () => {
  const { container, main, one, text } = show(viewOf(newPersonRows()));
  equal(container.querySelectorAll("h1").length, 1);
  equal(
    main.querySelector("h1, h2, h3")!.textContent,
    "Type the whole Bible",
    "the first heading is the challenge",
  );
  isTrue(text.includes("31,086"));
  equal(one('[data-gt="continue"]').textContent, "Start at John 1:1");
  equal(
    one('[data-gt="continue"]').getAttribute("href"),
    "/read/john/1?verse=1",
  );
  const learn = one('[data-gt="learn-link"]');
  isTrue(
    learn.textContent!.includes(
      "Can’t touch-type yet? Learn teaches the keys a few at a time, with words from the Bible.",
    ),
  );
  equal(learn.querySelector("a")!.getAttribute("href"), "/learn");
});

test("a person 40 days in reads the count and goes on where they stopped", () => {
  const { one, text } = show(viewOf(fortyDaysRows()));
  equal(one('[data-gt="bible-counter"]').dataset.typed, "1872");
  isTrue(text.includes("1,872"));
  isTrue(text.includes("31,086"));
  equal(one('[data-gt="continue"]').textContent, "Continue at Genesis 13:11");
  isFalse(text.includes("Can’t touch-type yet?"));
  equal(
    one('[data-gt="learn-link"] a').getAttribute("href"),
    "/learn",
    "Learn stays one press away",
  );
});

test("the total is the active translation's own", () => {
  isTrue(show(viewOf([], Pack.KJV)).text.includes("31,102"));
});

test("all 66 books stand on the page in Bible order, and each opens", () => {
  const { main } = show(viewOf(newPersonRows()));
  deepEqual(
    [...main.querySelectorAll('[data-gt="bible-shelf"] a')].map((a) =>
      a.getAttribute("href"),
    ),
    Pack.BSB.info.books.map(({ id }) => `/read/${id}`),
  );
});

test("ISC-115: no required book, rewards, scolding or claim about today before it is read", () => {
  for (const rows of [newPersonRows(), fortyDaysRows()]) {
    const { main, text } = show(viewOf(rows));
    isNull(
      /\b(must|unlock|locked|levels?|badges?|points?|missed|lost|broke|broken|failed|behind|streak|goal)\b/i.exec(
        text,
      ),
    );
    const rest = main.cloneNode(true) as HTMLElement;
    rest.querySelector('[data-gt="score"]')?.remove();
    isNull(/\b(rank\w*|scores?|leaderboards?)\b/i.exec(rest.textContent!));
    isNull(rest.querySelector('a[href$="/leaderboard"]'));
    cleanup();
  }
});

test("while the verses are read, the page makes no claim about the person", () => {
  const { text } = show(viewOf([], Pack.BSB, true));
  isFalse(text.includes("Can’t touch-type yet?"));
  isFalse(text.includes("Start at"));
});

test("a phone stays on the front page", async () => {
  const width = window.innerWidth;
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    writable: true,
    value: 390,
  });
  try {
    const Address = () => <output>{useLocation().pathname}</output>;
    const r = render(
      <TestProviders>
        <Routes>
          <Route path="/" element={<GutentypeHome />} />
        </Routes>
        <Address />
      </TestProviders>,
    );
    await r.findByRole("heading", { level: 1, name: "Type the whole Bible" });
    equal(r.getByRole("status").textContent, "/");
    equal(document.title, "Type the whole Bible · Gutentype");
  } finally {
    window.innerWidth = width;
  }
});
