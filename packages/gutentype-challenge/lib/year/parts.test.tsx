/* ISC-218, ISC-219 and ISC-222: Bible in a Year on the front page and in Read. */
import { afterEach, test } from "node:test";
import { Pack } from "@gutentype/content";
import { cleanup, render } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { equal, isNull } from "rich-assert";
import { countBible, findNextVerse, versesTyped } from "../bible-count.ts";
import { type BibleView, type TypedVerse } from "../contract.ts";
import { localDate } from "../daily/dates.ts";
import { YearCard, YearLine } from "./parts.tsx";
import { versesOfPart, yearPlan } from "./year.ts";

afterEach(cleanup);

const pack = Pack.BSB;
const today = localDate();
const rowsOf = (parts: (typeof yearPlan)[number]): TypedVerse[] =>
  parts.flatMap((part) =>
    [...versesOfPart(part, pack)].map((at) => ({
      ...at,
      pack: "bsb",
      book: part.book,
      speed: 200,
      accuracy: 1,
      ts: 1,
    })),
  );
const viewOf = (rows: readonly TypedVerse[], pending = false): BibleView => ({
  count: countBible(rows, pack),
  next: findNextVerse(rows, pack),
  typed: pending ? undefined : versesTyped(rows, pack),
  pending,
});

function card(view: BibleView, start: string) {
  const { container } = render(
    <MemoryRouter>
      <YearCard view={view} start={start} />
    </MemoryRouter>,
  );
  return {
    text: container.textContent!,
    go: container.querySelector("[data-gt=year-go]"),
  };
}

function line(view: BibleView, start: string, book: string, chapter: number) {
  const { container } = render(
    <MemoryRouter>
      <YearLine
        finished={false}
        view={view}
        start={start}
        book={book}
        chapter={chapter}
      />
    </MemoryRouter>,
  );
  return container;
}

test("someone who has not joined sees one offer, and nothing in Read", () => {
  const seen = card(viewOf([]), "");
  equal(seen.text.includes("See the plan"), true);
  isNull(seen.go);
  equal(line(viewOf([]), "", "genesis", 1).innerHTML, "");
});

test("today's parts, how far they are and the next verse", () => {
  const fresh = card(viewOf([]), today);
  equal(fresh.text.includes("Day 1 of 365"), true);
  equal(fresh.text.includes("Genesis 1–2"), true);
  equal(fresh.go!.textContent, "Start at Genesis 1:1");
  cleanup();
  const half = card(viewOf(rowsOf([yearPlan[0][0]])), today);
  equal(half.go!.textContent, "Continue at Matthew 1:1");
  cleanup();
  const done = card(viewOf(rowsOf(yearPlan[0])), today);
  equal(done.text.includes("Day 1 is done"), true);
  isNull(done.go);
});

test("before the account has answered no number is claimed", () => {
  equal(/typed|done/.test(card(viewOf([], true), today).text), false);
  equal(line(viewOf([], true), today, "genesis", 1).innerHTML, "");
});

test("in Read: how far the day is, then the way on, then that it is done", () => {
  const open = line(viewOf([]), today, "genesis", 1);
  equal(open.textContent!.includes("Day 1 · "), true);
  isNull(open.querySelector(".gt-btn"));
  cleanup();
  const on = line(viewOf(rowsOf([yearPlan[0][0]])), today, "genesis", 2);
  equal(on.querySelector(".gt-btn")!.textContent, "Next: Matthew 1:1");
  equal(
    on.querySelector(".gt-btn")!.getAttribute("href"),
    "/read/matthew/1?verse=1",
  );
  cleanup();
  const done = line(viewOf(rowsOf(yearPlan[0])), today, "matthew", 1);
  equal(done.textContent!.includes("Day 1 is done"), true);
  cleanup();
  equal(line(viewOf([]), today, "john", 1).innerHTML, "", "not of this day");
});
