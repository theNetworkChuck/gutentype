import { readFileSync } from "node:fs";
import { test } from "node:test";
import { deepEqual, isTrue } from "rich-assert";

/*
 * No book's name breaks inside a word on the Read index. Read from the stylesheets, for the test environment has no
 * layout.
 */

const read = (path: string) =>
  readFileSync(new URL(path, import.meta.url), "utf-8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\s+/g, " ")
    .replace(/\( /g, "(")
    .replace(/ \)/g, ")");

const parts = read("./styles/parts.less");
const page = read("../../gutentype-read/lib/Read.module.less");

/** One rule, with what it says for narrower windows. */
function rule(less: string, start: string, end: string): string {
  const from = less.indexOf(start);
  const to = less.indexOf(end, from);
  isTrue(from >= 0 && to > from, `no ${start}`);
  return less.slice(from, to);
}

const columns = (rule: string) =>
  [...rule.matchAll(/grid-template-columns: ([^;]+);/g)].map(
    ([, value]) => value,
  );

test("a book's card gives the longest word of its name room first", () => {
  deepEqual(columns(rule(parts, ".gt-book {", "&:hover")), [
    "18px minmax(min-content, 1fr) auto",
  ]);
});

test("the cards are as many to a row as leave room for a name and its count", () => {
  deepEqual(columns(rule(parts, ".gt-books {", ".gt-book {")), [
    'repeat(auto-fill, minmax(~"max(var(--book-least), (100% - 30px) / 4 - 1px)", 1fr))',
    'repeat(auto-fill, minmax(~"max(var(--book-least), (100% - 20px) / 3 - 1px)", 1fr))',
    "minmax(0, 1fr)",
  ]);
  isTrue(/\.gt-books \{ --book-least: 240px;/.test(parts));
});

test("the book to keep going with gives its name room, and its button gives way", () => {
  deepEqual(
    columns(rule(parts, ".gt-keep {", ".gt-keep__name"))[0],
    "minmax(min-content, 1fr) auto",
  );
  const button = rule(page, ".resumeBtn {", "}");
  isTrue(/white-space: normal;/.test(button), button);
  isTrue(!/@media/.test(button), button);
});
