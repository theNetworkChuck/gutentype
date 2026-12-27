import { test } from "node:test";
import { deepEqual, isTrue } from "rich-assert";
import { challengeCopy } from "./copy.ts";

/** Every string the parts can show, the ones with numbers and names filled in. */
function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value === "function") return [String(value("done", 2, 3))];
  return Object.values(value as object).flatMap(strings);
}

const all = strings(challengeCopy);
const hits = (words: RegExp) => all.filter((s) => words.test(s));

test("ISC-116: no string preaches, nudges or points at a church", () => {
  isTrue(all.length > 20);
  deepEqual(
    hits(
      /\b(pray|devotion|worship|church|sermon|reading plan|bless|amen|salvation|gospel|jesus|christ|lord|god|holy|faith|repent|sin|heaven|ministr|spiritual|scripture|should|don't forget|come back)\w*/i,
    ),
    [],
  );
});

test("ISC-115: no string ranks, scores or scolds", () => {
  deepEqual(
    hits(
      /\b(rank|level|points?|score|leaderboard|badge|top \d|missed|lost|broke|failed|behind)\b/i,
    ),
    [],
  );
});
