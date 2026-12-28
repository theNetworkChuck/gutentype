/*
 * Learn's pure helpers: the tour never renders (ISC-69), and the lesson-ten counter fires on the crossing only
 * (CONTRACTS § 4). And the README's first line, which says what the front page says (ISC-98).
 */
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { crossesLessonTen, withoutTour } from "@gutentype/pages";
import { Settings } from "@keybr/settings";
import { equal, isFalse, isTrue } from "rich-assert";

test("the README opens with the challenge", () => {
  const readme = readFileSync(
    new URL("../../../README.md", import.meta.url),
    "utf-8",
  );
  equal(readme.split("\n")[0], "# Gutentype: type the whole Bible");
});

test("the lesson-ten counter fires only when the count crosses ten", () => {
  isTrue(crossesLessonTen(9, 10));
  isTrue(crossesLessonTen(0, 12));
  isFalse(crossesLessonTen(0, 9));
  isFalse(crossesLessonTen(10, 11));
  // A second device loading an account's 40 results is not a new person passing lesson ten.
  isFalse(crossesLessonTen(40, 40));
});

test("a fresh profile's settings lose the new-profile mark that opens Keybr's tour", () => {
  const fresh = new Settings(undefined, true);
  isTrue(fresh.isNew);
  const cleared = withoutTour(fresh);
  isFalse(cleared.isNew);
  equal(JSON.stringify(cleared.toJSON()), JSON.stringify(fresh.toJSON()));
});

test("settings that are not new pass through untouched", () => {
  const settings = new Settings({ "gutentype.pack": "kjv" });
  equal(withoutTour(settings), settings);
});
