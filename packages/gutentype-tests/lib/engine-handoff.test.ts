/*
 * Where Learn goes from Keybr's lessons to the engine's: ISC-156 (under 26 unlocked letters the lesson is Keybr's,
 * at 26 the engine's) and ISC-157 (a person whose Read record shows every letter at the target speed starts on the
 * engine, with no Learn history at all).
 */
import { test } from "node:test";
import { loadBook, Pack } from "@gutentype/content";
import {
  makeTypist,
  type TypedVerse,
  type TypistOptions,
} from "@gutentype/engine";
import {
  lettersKnownInRead,
  lettersUnlocked,
  pastLetters,
  readLetterMinimum,
  readLetterWindow,
} from "@gutentype/lesson";
import {
  fixedTypist,
  scriptureLesson,
  simulate,
} from "@gutentype/tools/lib/learn-sim.ts";
import { lessonProps } from "@keybr/lesson";
import { LCG } from "@keybr/rand";
import { makeKeyStatsMap } from "@keybr/result";
import { Settings } from "@keybr/settings";
import { equal, isFalse, isTrue } from "rich-assert";
import { typeSlower } from "./engine-handoff-helpers.ts";
import { stageStats } from "./learn-helpers.ts";

const lesson = await scriptureLesson(Pack.BSB);
const target = lesson.settings.get(lessonProps.targetSpeed);

/** John 1 to 5 typed in Read: every letter of the alphabet many times over. */
const texts = (await loadBook(Pack.BSB, "john")).chapters
  .slice(0, 5)
  .flatMap((verses, c) =>
    verses.map((text, v) => ({ chapter: c + 1, verse: v + 1, text })),
  )
  .filter(({ text }) => text !== "");

const typedInRead = (
  options: Partial<TypistOptions> & {
    readonly weaknesses?: Parameters<typeof makeTypist>[0]["weaknesses"];
  },
  touch = false,
): TypedVerse[] => {
  const typist = makeTypist({ seed: 7, ...options });
  return texts.map(({ chapter, verse, text }, i) =>
    typist.verse(
      { pack: "bsb", book: "john", chapter, verse },
      text,
      1_767_225_600_000 + i * 60_000,
      touch,
    ),
  );
};

const known = (records: readonly TypedVerse[]) =>
  lettersKnownInRead(lesson.letters, target, records);

test("ISC-156: under 26 unlocked letters the lesson is Keybr's, and at 26 the engine's", () => {
  equal(lesson.letters.length, 26);
  for (let k = 6; k <= 26; k++) {
    const keys = lesson.update(stageStats(lesson, k));
    equal(keys.findIncludedKeys().length, k);
    equal(lettersUnlocked(keys), k === 26, `${k} letters`);
  }
});

test("ISC-156: a person's own Learn results decide it, on the result that unlocks the last letter", () => {
  const { results, lessonsToUnlockAll } = simulate(lesson, fixedTypist);
  isTrue(lessonsToUnlockAll != null);
  isFalse(pastLetters(lesson, [], []));
  isFalse(pastLetters(lesson, results.slice(0, -1), []));
  isTrue(pastLetters(lesson, results, []));
});

test("ISC-156: slower verses after the hand-off send nobody back, where Keybr locks the last letter again", async () => {
  const strict = await scriptureLesson(
    Pack.BSB,
    new Settings().set(lessonProps.guided.recoverKeys, true),
  );
  const { results, lessonsToUnlockAll } = simulate(strict, fixedTypist);
  isTrue(lessonsToUnlockAll != null);
  // Learn hands over on the result that unlocks the last letter, and not before.
  isFalse(pastLetters(strict, results.slice(0, -1), []));
  isTrue(pastLetters(strict, results, []));

  const slower = typeSlower(strict, texts.slice(0, 20), results);
  let lockedAgain = 0;
  for (let n = 1; n <= slower.length; n++) {
    const all = [...results, ...slower.slice(0, n)];
    const keys = strict.update(makeKeyStatsMap(strict.letters, all));
    if (!lettersUnlocked(keys)) lockedAgain += 1;
    isTrue(pastLetters(strict, all, []), `${n} slower verses`);
  }
  isTrue(lockedAgain > 0);
});

test("ISC-156: the text under 26 letters is the one Keybr's lesson gave before", () => {
  // Nothing about the hand-off is in the lesson: asking changes no text.
  const keys = lesson.update(stageStats(lesson, 12));
  const before = lesson.generate(keys, LCG(3));
  isFalse(pastLetters(lesson, [], typedInRead({ wpm: 20 })));
  equal(String(lesson.generate(keys, LCG(3))), String(before));
});

test("ISC-156: letters a person put in play by hand count once they were typed at the target", async () => {
  const forced = await scriptureLesson(
    Pack.BSB,
    new Settings().set(lessonProps.guided.alphabetSize, 1),
  );
  const keys = forced.update(stageStats(forced, 6));
  equal(keys.findIncludedKeys().length, 26);
  isFalse(lettersUnlocked(keys));
});

test("ISC-157: a Read record at the target speed on every letter starts on the engine", () => {
  const records = typedInRead({ wpm: 60 });
  isTrue(known(records));
  isTrue(pastLetters(lesson, [], records));
});

test("ISC-157: one letter under the target keeps the person on Keybr's letters", () => {
  isFalse(
    known(
      typedInRead({
        wpm: 60,
        weaknesses: [{ spot: { level: "letter", value: "m" }, slowdown: 3 }],
      }),
    ),
  );
  isFalse(known(typedInRead({ wpm: 20 })));
  isFalse(known([]));
});

test("ISC-157: a letter never met, or met too few times, is not known", () => {
  const stroke = (expected: string) => ({ expected, ms: 100 });
  const record = (text: string): TypedVerse => ({
    pack: "bsb",
    book: "john",
    chapter: 1,
    verse: 1,
    finishedAt: 1,
    touch: false,
    // The first key of a verse has no time of its own.
    keys: [{ expected: " ", ms: 0 }, ...[...text].map(stroke)],
  });
  const all = lesson.letters
    .map(({ codePoint }) => String.fromCodePoint(codePoint))
    .join("");
  isFalse(known([record(all.repeat(readLetterMinimum - 1))]));
  isTrue(known([record(all.repeat(readLetterMinimum))]));
  isTrue(known([record(all.toUpperCase().repeat(readLetterMinimum))]));
  isFalse(known([record(all.slice(1).repeat(readLetterWindow))]));
});

test("ISC-157: a phone's record says nothing about the letters", () => {
  isFalse(known(typedInRead({ wpm: 60 }, true)));
});

test("ISC-157: a slow week after it sends nobody back", () => {
  isTrue(
    known([...typedInRead({ wpm: 60 }), ...typedInRead({ wpm: 15, seed: 8 })]),
  );
});
