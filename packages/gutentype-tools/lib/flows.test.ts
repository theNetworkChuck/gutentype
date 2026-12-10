import { test } from "node:test";
import { deepEqual, equal, isTrue } from "rich-assert";
import { flows } from "./flows.ts";
import { flowsPage } from "./flows-page.ts";
import { makeSeed, seedExpression } from "./seed.ts";

test("every flow has a capture name of its own", () => {
  const ids = flows.map(({ id }) => id);
  deepEqual([...new Set(ids)], ids);
  isTrue(ids.every((id) => /^[a-z0-9-]+$/.test(id)));
});

test("the page lists every flow", () => {
  const page = flowsPage(flows);
  isTrue(
    flows.every(({ id, proof }) => page.includes(id) && page.includes(proof)),
  );
});

test("only Keybr's theme menus leave", () => {
  deepEqual(
    flows.filter(({ leaves }) => leaves).map(({ id }) => id),
    ["theme-menu", "site-font-menu"],
  );
});

test("the seed is the same history every time", () => {
  const now = Date.UTC(2026, 11, 10, 12);
  const seed = makeSeed(now);
  deepEqual(seed, makeSeed(now));
  const count = (book: string, chapter: number) =>
    seed.read.filter((row) => row.book === book && row.chapter === chapter)
      .length;
  equal(count("john", 1), 51);
  equal(count("john", 5), 2);
  equal(count("3-john", 1), 14);
  equal(seed.lessons.length, 30);
  isTrue([...seed.read, ...seed.lessons].every(({ ts }) => ts < now));
  isTrue(seed.read.every(({ accuracy }) => accuracy > 0 && accuracy <= 1));
  isTrue(
    seed.lessons.every(
      ({ n, t, e }) => n > 0 && Number.isSafeInteger(t) && e < n,
    ),
  );
});

test("the seed is an expression a page can run", () => {
  isTrue(
    new Function(`return ${seedExpression(makeSeed(0))}`) instanceof Function,
  );
});
