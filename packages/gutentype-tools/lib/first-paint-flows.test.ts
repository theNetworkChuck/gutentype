import { test } from "node:test";
import { deepEqual } from "rich-assert";
import { falselySaid } from "./first-paint-flows.ts";

const number = ".gt-bible__n";
const now = { [number]: ["67 of 31,086 verses typed"] };

test("the right number passes, and a wait where the page may wait", () => {
  deepEqual(falselySaid(now, now, false), []);
  const waited = { [number]: ["counting verses", ...now[number]] };
  deepEqual(falselySaid(waited, now, true), []);
  deepEqual(falselySaid(waited, now, false), [`${number}: "counting verses"`]);
});

test("a stale number fails, as zero does, though the page ends at the right one", () => {
  for (const n of [66, 0]) {
    const text = `${n} of 31,086 verses typed`;
    const said = { [number]: [text, ...now[number]] };
    deepEqual(falselySaid(said, now, true), [`${number}: "${text}"`]);
  }
});

test("a part that is gone in the end is still judged", () => {
  deepEqual(falselySaid({ ".gt-go": ["start at john 1:1"] }, now, true), [
    `.gt-go: "start at john 1:1"`,
  ]);
});
