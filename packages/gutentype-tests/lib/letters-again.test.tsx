/* The letter lessons again, for someone past the letters (ISC-223, ISC-224, ISC-225). */
import "./swapped.ts";
import { test } from "node:test";
import { gutentypeProps } from "@gutentype/content";
import { Pack } from "@gutentype/content";
import { lettersUnlocked, pastLetters } from "@gutentype/lesson";
import {
  toCoach,
  toLetters,
} from "@gutentype/pages/lib/learn/letters-again.ts";
import {
  fixedTypist,
  scriptureLesson,
  simulate,
} from "@gutentype/tools/lib/learn-sim.ts";
import { type Lesson } from "@keybr/lesson";
import { makeKeyStatsMap, type Result } from "@keybr/result";
import { Settings } from "@keybr/settings";
import { deepEqual, equal, isFalse, isTrue } from "rich-assert";

const before = await scriptureLesson(Pack.BSB, new Settings());
const { results } = simulate(before, fixedTypist);
const last = results.at(-1)!.timeStamp;
const inPlay = (lesson: Lesson, results: readonly Result[]) =>
  lesson
    .update(makeKeyStatsMap(lesson.letters, lesson.filter(results)))
    .findIncludedKeys().length;

test("ISC-223: every letter unlocked before, the lessons start from six again and unlock from there", async () => {
  equal(inPlay(before, results), 26);
  const again = await scriptureLesson(
    Pack.BSB,
    toLetters(new Settings(), before, results, last + 1),
  );
  equal(inPlay(again, results), 6);
  // The same lessons typed once more, after the button was pressed.
  const later = results.map(
    (r) =>
      new (r.constructor as any)(
        r.layout,
        r.textType,
        r.timeStamp + last,
        r.length,
        r.time,
        r.errors,
        r.histogram,
      ) as Result,
  );
  isTrue(inPlay(again, [...results, ...later.slice(0, 12)]) > 6);
  equal(inPlay(again, [...results, ...later]), 26);
  isTrue(
    lettersUnlocked(
      again.update(
        makeKeyStatsMap(again.letters, again.filter([...results, ...later])),
      ),
    ),
  );
});

test("ISC-224: back to the coach and to the letters again keeps the place", () => {
  const first = toLetters(new Settings(), before, results, last + 1);
  const again = toLetters(toCoach(first), before, results, last + 2);
  equal(again.get(gutentypeProps.lettersSince), last + 1);
  isTrue(again.get(gutentypeProps.letters));
  isFalse(toCoach(first).get(gutentypeProps.letters));
});

test("ISC-225: on the letters the person is still past them, and off them every lesson counts", async () => {
  const on = await scriptureLesson(
    Pack.BSB,
    toLetters(new Settings(), before, results, last + 1),
  );
  isTrue(pastLetters(on, results, []));
  const off = await scriptureLesson(Pack.BSB, toCoach(on.settings));
  deepEqual(off.filter(results), before.filter(results));
  equal(off.filter(results).length, results.length);
});

test("ISC-224: once all the letters were unlocked again, the button starts from six once more", async () => {
  // Started before the lessons that unlocked all 26.
  const first = toLetters(new Settings(), before, [], 1);
  const again = toLetters(toCoach(first), before, results, last + 1);
  equal(again.get(gutentypeProps.lettersSince), last + 1);
  equal(inPlay(await scriptureLesson(Pack.BSB, again), results), 6);
});
