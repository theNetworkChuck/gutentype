import { afterEach, test } from "node:test";
import { Pack } from "@gutentype/content";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { type ReactNode } from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { deepEqual, equal, isNull, isTrue } from "rich-assert";
import { fortyDaysRows, newPersonRows } from "./fixtures.ts";
import {
  BibleCounter,
  BibleShelf,
  ByBookList,
  ContinueLink,
  countBible,
  findNextVerse,
  type TypedVerse,
  useBibleView,
  verseFromQuery,
  type VerseSource,
} from "./index.ts";

afterEach(cleanup);

/** A stand-in for Read's store: every pack loads when told to. */
function source() {
  const views = new Map<string, ReturnType<VerseSource["view"]>>();
  const listeners = new Set<() => void>();
  const asked: string[] = [];
  const none = { rows: [], loading: true };
  return {
    asked,
    load: async (pack: string) => {
      asked.push(pack);
    },
    view: (pack: string) => views.get(pack) ?? none,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set: (pack: string, rows: readonly TypedVerse[], loading = false) => {
      views.set(pack, { rows: rows.filter((r) => r.pack === pack), loading });
      for (const listener of listeners) listener();
    },
  };
}

function Parts({ from, pack }: { from: VerseSource; pack: Pack }): ReactNode {
  const view = useBibleView(from, pack);
  return (
    <>
      <BibleCounter view={view} />
      <BibleCounter view={view} size="line" />
      <ContinueLink view={view} />
      <BibleShelf view={view} />
      <ByBookList view={view} />
    </>
  );
}

function Verse(): ReactNode {
  const { pathname, search } = useLocation();
  return <output>{`${pathname} ${verseFromQuery(search)}`}</output>;
}

function show(rows: readonly TypedVerse[] | null, pack: Pack = Pack.BSB) {
  const from = source();
  const load = (rows: readonly TypedVerse[]) => {
    act(() => {
      for (const { id } of Pack.ALL) from.set(id, rows);
    });
  };
  const { container } = render(
    <MemoryRouter>
      <Routes>
        <Route index={true} element={<Parts from={from} pack={pack} />} />
        <Route path="*" element={<Verse />} />
      </Routes>
    </MemoryRouter>,
  );
  if (rows != null) load(rows);
  const all = (selector: string) => [
    ...container.querySelectorAll<HTMLElement>(selector),
  ];
  return { from, load, all, one: (selector: string) => all(selector)[0] };
}

const text = (el: Element) => el.textContent!.replace(/\s+/g, " ").trim();

test("a person 40 days in: every part says the same numbers", () => {
  const { from, all, one } = show(fortyDaysRows());
  deepEqual(from.asked, ["bsb", "kjv"]);
  for (const el of all('[data-gt="bible-counter"]')) {
    deepEqual([el.dataset.typed, el.dataset.total], ["1872", "31086"]);
    isTrue(text(el).startsWith("1,872 of 31,086 verses typed"), text(el));
  }
  equal(text(one('[data-gt="continue"]')), "Continue at Genesis 13:11");
  equal(all('[data-gt="bible-shelf"] [data-gt-book]').length, 66);
  equal(all(".gt-spine[data-state=done]").length, 5);
  equal(all(".gt-spine[data-state=work]").length, 4);
  equal(
    one('.gt-shelf [data-gt-book="genesis"] a').getAttribute("aria-label"),
    "Genesis, in progress, 12 of 50 chapters done",
  );
  equal(
    text(one('[data-gt="by-book"] [data-gt-book="genesis"]')),
    "Genesis329 of 1,533 verses, in progress",
  );
});

test("a new person: the total, 0 typed, and Start at John 1:1", () => {
  const { all, one } = show(newPersonRows());
  equal(
    text(one('[data-gt="bible-counter"]')),
    "31,086 verses to type, any book in any order0 typed · 0 of 66 books · 0 of 1,189 chapters",
  );
  equal(one('[data-gt="bible-counter"]').dataset.typed, "0");
  isTrue(
    text(all('[data-gt="bible-counter"]')[1]).startsWith(
      "0 of 31,086 verses typed",
    ),
  );
  equal(text(one('[data-gt="continue"]')), "Start at John 1:1");
  equal(all(".gt-bybook .gt-hint").length, 2);
});

test("on KJV the total is KJV's", () => {
  const { one } = show(newPersonRows(), Pack.KJV);
  equal(one('[data-gt="bible-counter"]').dataset.total, "31102");
});

test("no number and no verse is claimed before the rows are read", () => {
  const { load, one } = show(null);
  const counter = one('[data-gt="bible-counter"]');
  equal(counter.getAttribute("aria-busy"), "true");
  equal(counter.dataset.typed, undefined);
  equal(text(one('[data-gt="continue"]')), "All 66 books");
  equal(one('[data-gt="continue"]').getAttribute("href"), "/read");
  load(fortyDaysRows());
  equal(counter.getAttribute("aria-busy"), null);
  equal(counter.dataset.typed, "1872");
});

test("rows this browser holds show while the account is still being read", () => {
  const { from, one } = show(null);
  act(() => {
    from.set("bsb", fortyDaysRows(), true);
  });
  equal(one('[data-gt="bible-counter"]').getAttribute("aria-busy"), null);
});

test("a verse finished while the page is open raises the number by one", () => {
  const { load, one } = show(newPersonRows());
  load([{ pack: "bsb", book: "john", chapter: 1, verse: 1, ts: 1 }]);
  equal(one('[data-gt="bible-counter"]').dataset.typed, "1");
  equal(text(one('[data-gt="continue"]')), "Continue at John 1:2");
});

test("Continue's address names the verse, so it opens however the link is followed", () => {
  const { one } = show(fortyDaysRows());
  equal(
    one('[data-gt="continue"]').getAttribute("href"),
    "/read/genesis/13?verse=11",
  );
  fireEvent.click(one('[data-gt="continue"]'));
  equal(text(one("output")), "/read/genesis/13 11");
});

test("an address without a verse, or with something else there, names none", () => {
  for (const query of ["", "?x=3", "?verse=", "?verse=0", "?verse=-3"]) {
    isNull(verseFromQuery(query));
  }
  for (const query of ["?verse=1.5", "?verse=3x", "?verse=1000"]) {
    isNull(verseFromQuery(query));
  }
  equal(verseFromQuery("?verse=176"), 176);
});

test("the by-book list shows the started books, then all of them, in Bible order", () => {
  const { all, one } = show(fortyDaysRows());
  const ids = () =>
    all('[data-gt-testament="old"] [data-gt-book]').map(
      (el) => el.dataset.gtBook,
    );
  deepEqual(ids(), ["genesis", "ruth", "psalms", "proverbs", "jonah"]);
  fireEvent.click(one('[data-gt-testament="old"] button'));
  deepEqual(
    ids(),
    Pack.BSB.info.books.slice(0, 39).map(({ id }) => id),
  );
});

test("`all` lists 66 books and draws no button", () => {
  const view = {
    count: countBible([], Pack.BSB),
    next: findNextVerse([], Pack.BSB),
    pending: false,
  };
  const { container } = render(
    <MemoryRouter>
      <ByBookList view={view} all={true} />
    </MemoryRouter>,
  );
  equal(container.querySelectorAll("[data-gt-book]").length, 66);
  equal(container.querySelectorAll("button").length, 0);
});

test("every state on a part has a word and its own shape", () => {
  const { all, one } = show(fortyDaysRows());
  const syms = (selector: string) =>
    new Set(all(selector).map((el) => el.querySelector("[data-sym]")));
  for (const [state, sym] of [
    ["done", "tick"],
    ["work", "half"],
  ]) {
    const drawn = [...syms(`.gt-spine[data-state=${state}]`)];
    isTrue(
      drawn.every((el) => el?.getAttribute("data-sym") === sym),
      state,
    );
  }
  deepEqual([...syms(".gt-spine[data-state=new]")], [null]);
  equal(text(one(".gt-legend")), "finishedin progressnot started");
});
