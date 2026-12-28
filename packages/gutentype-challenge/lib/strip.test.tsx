/*
 * The strip of all 66 books: what it shows of a count, what a share link carries of it, and the shapes the share
 * picture draws.
 */
import { afterEach, test } from "node:test";
import { Pack } from "@gutentype/content";
import { cleanup, render } from "@testing-library/react";
import { deepEqual, equal, isNull, isTrue } from "rich-assert";
import { fortyDaysRows, newPersonRows } from "./fixtures.ts";
import {
  BibleStrip,
  BookStrip,
  countBible,
  readStrip,
  standingText,
  stripFrom,
  stripShapes,
  type TypedVerse,
  writeStrip,
} from "./index.ts";

afterEach(cleanup);

const viewOf = (rows: readonly TypedVerse[], pending = false) => ({
  count: countBible(rows, Pack.BSB),
  next: null,
  pending,
});

function strip(container: Element) {
  const root = container.querySelector<HTMLElement>('[data-gt="bible-strip"]')!;
  const books = [...root.querySelectorAll<HTMLElement>("i")];
  const ids = (is: (el: HTMLElement) => boolean) =>
    books.filter(is).map((el) => el.dataset.book);
  return { root, books, ids };
}

const code = writeStrip(countBible(fortyDaysRows(), Pack.BSB).books);

test("one segment a book, in Bible order, wide as the book is long and filled as far as it is typed", () => {
  const { root, books, ids } = strip(
    render(<BibleStrip view={viewOf(fortyDaysRows())} />).container,
  );
  deepEqual(
    ids(() => true),
    Pack.BSB.info.books.map(({ id }) => id),
  );
  deepEqual(
    ids((el) => el.dataset.state === "done"),
    ["ruth", "jonah", "john", "philippians", "james"],
  );
  deepEqual(
    ids((el) => el.dataset.state === "work"),
    ["genesis", "psalms", "proverbs", "mark"],
  );
  equal(ids((el) => el.dataset.state === "new").length, 57);
  equal(root.getAttribute("role"), "img");
  equal(
    root.getAttribute("aria-label"),
    "5 of 66 books finished, 4 in progress",
  );
  const { style } = books[0];
  equal(style.getPropertyValue("--grow"), String(Math.round(1533 ** 0.75)));
  equal(style.getPropertyValue("--c"), "0.215");
  // The New Testament stands a little apart.
  deepEqual(
    ids((el) => el.hasAttribute("data-apart")),
    ["matthew"],
  );
});

test("a new person's strip has 66 outlines", () => {
  const { root, ids } = strip(
    render(<BibleStrip view={viewOf(newPersonRows())} />).container,
  );
  equal(ids((el) => el.dataset.state === "new").length, 66);
  equal(
    root.getAttribute("aria-label"),
    "0 of 66 books finished, 0 in progress",
  );
});

test("before the verses are read no segment has a mark and nothing is said", () => {
  const { root, ids } = strip(
    render(<BibleStrip view={viewOf([], true)} />).container,
  );
  equal(ids((el) => el.dataset.state === "wait").length, 66);
  equal(root.getAttribute("aria-hidden"), "true");
  isNull(root.getAttribute("aria-label"));
  isNull(root.getAttribute("role"));
});

test("a share link carries the strip as one digit a book", () => {
  equal(code.length, 66);
  equal(code[0], "2"); // Genesis: 329 of 1,533, in ninths.
  equal([...code].filter((digit) => digit === "9").length, 5);
  equal(readStrip(code, Pack.BSB, "john"), code);
  const { root, ids } = strip(
    render(<BookStrip books={stripFrom(code, Pack.BSB)} here="john" />)
      .container,
  );
  equal(
    root.getAttribute("aria-label"),
    "5 of 66 books finished, 4 in progress",
  );
  deepEqual(
    ids((el) => el.hasAttribute("data-here")),
    ["john"],
  );
  equal(
    standingText({ typed: 1872, total: 31086, books: code }),
    "5 of 66 books · 1,872 of 31,086 verses",
  );
  equal(
    standingText({ typed: 1872, total: 31086 }),
    "1,872 of 31,086 verses of the Bible typed",
  );
});

test("one verse of a long book is in progress, and a book one verse short is not finished", () => {
  const verse = { pack: "bsb", book: "psalms", chapter: 1, verse: 1, ts: 1 };
  equal(writeStrip(countBible([verse], Pack.BSB).books)[18], "1");
  const john = fortyDaysRows().filter(({ book }) => book === "john");
  equal(writeStrip(countBible(john.slice(1), Pack.BSB).books)[42], "8");
});

test("a strip that is not one is no strip", () => {
  for (const bad of [null, "", "9", `${code}0`, code.replace("9", "x")]) {
    isNull(readStrip(bad, Pack.BSB, "john"));
  }
  // The card is for a finished book.
  isNull(readStrip(code, Pack.BSB, "genesis"));
  isNull(readStrip(code, Pack.BSB, "hezekiah"));
});

test("the picture's shapes: every book outlined, the finished solid, the started hatched, all inside the box", () => {
  const box = { x: 64, y: 362, width: 1072, height: 50 };
  const shapes = stripShapes(stripFrom(code, Pack.BSB), "james", box);
  equal(shapes.outline.length, 66);
  equal(shapes.solid.length, 5);
  isTrue(shapes.hatch.length >= 4);
  equal(shapes.here.length, 1);
  const { outline, solid, hatch } = shapes;
  for (const [x, y] of [...outline, ...solid, ...hatch].flat()) {
    isTrue(x >= box.x - 0.01 && x <= box.x + box.width + 0.01, `x ${x}`);
    isTrue(y >= box.y - 0.01 && y <= box.y + box.height + 0.01, `y ${y}`);
  }
  // It ends where the box does.
  const right = Math.max(...outline.flat().map(([x]) => x));
  isTrue(Math.abs(right - box.x - box.width) < 1, `ends at ${right}`);
});
