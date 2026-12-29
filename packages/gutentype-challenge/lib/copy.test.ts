import { test } from "node:test";
import { deepEqual, isTrue } from "rich-assert";
import { challengeCopy } from "./copy.ts";
import { scoreCopy } from "./score/copy.ts";

/** Every string the parts can show, the ones with numbers and names filled in. */
function strings(value: unknown, first: string | number): string[] {
  if (typeof value === "string") return [value];
  if (typeof value === "function") return [String(value(first, 25, 3))];
  return Object.values(value as object).flatMap((v) => strings(v, first));
}

const challenge = strings(challengeCopy, "done");
const all = [...challenge, ...strings(scoreCopy, 1), ...strings(scoreCopy, 25)];
const hits = (words: RegExp) => all.filter((s) => words.test(s));

test("ISC-116: no string preaches, nudges or points at a church", () => {
  isTrue(challenge.length > 20);
  deepEqual(
    hits(
      /\b(pray|devotion|worship|church|sermon|reading plan|bless|amen|salvation|gospel|jesus|christ|lord|god|holy|faith|repent|sin|heaven|ministr|spiritual|scripture|should|don't forget|come back)\w*/i,
    ),
    [],
  );
});

test("ISC-115: no levels, badges, points or scolding, including in the score readout", () => {
  deepEqual(
    hits(
      /\b(levels?|points?|badges?|missed|lost|broke|broken|failed|behind)\b/i,
    ),
    [],
  );
});

test("ISC-115: only the readout speaks of scores or ranking", () => {
  deepEqual(
    challenge.filter((text) =>
      /\b(rank\w*|scores?|leaderboards?|top \d+)\b/i.test(text),
    ),
    [],
  );
});
