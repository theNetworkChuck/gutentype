import { type TypedVerse } from "@gutentype/engine";
import { type Lesson, type LessonKeys, lessonProps } from "@keybr/lesson";
import { type Letter } from "@keybr/phonetic-model";
import { MutableKeyStatsMap, type Result } from "@keybr/result";
import { ScriptureLesson } from "./lesson.ts";

/** How many of a letter's latest keys its speed in Read is taken over, and the fewest that say anything. */
export const readLetterWindow = 10;
export const readLetterMinimum = 3;

/**
 * ISC-156: every letter is unlocked by Keybr's own rule. A letter that is only in play because the person set a larger
 * alphabet counts once it was typed at the target speed.
 */
export function lettersUnlocked(lessonKeys: LessonKeys): boolean {
  return [...lessonKeys].every(
    ({ isIncluded, isForced, bestConfidence }) =>
      isIncluded && (!isForced || (bestConfidence ?? 0) >= 1),
  );
}

/**
 * ISC-156: every letter was unlocked after some result, be it the last one or one long before. Keybr can lock a letter
 * again: when a next key also needs the previous keys above the target speed, a few slow results take the last one
 * away. Learn has handed over by then, and that stays.
 */
export function lettersOnceUnlocked(
  lesson: Lesson,
  results: readonly Result[],
): boolean {
  const stats = new MutableKeyStatsMap(lesson.letters);
  const every =
    lesson instanceof ScriptureLesson
      ? lesson.everyResult(results)
      : lesson.filter(results);
  for (const result of every) {
    stats.append(result);
    if (lettersUnlocked(lesson.update(stats))) return true;
  }
  return false;
}

/**
 * ISC-157: typing the Bible has shown every letter at the target speed (characters a minute), each at some time over
 * its latest keys then. Once is enough, as it is for Keybr's own unlocking, so a slow week sends nobody back.
 */
export function lettersKnownInRead(
  letters: readonly Letter[],
  targetSpeed: number,
  records: readonly TypedVerse[],
): boolean {
  const most = 60_000 / targetSpeed;
  const left = new Set(letters.map(({ codePoint }) => codePoint));
  const recent = new Map<number, number[]>();
  for (const { touch, keys } of records) {
    if (left.size === 0) break;
    if (touch) continue;
    // Nothing was timed before the first key.
    for (let i = 1; i < keys.length; i++) {
      const codePoint = keys[i].expected.toLowerCase().codePointAt(0)!;
      if (!left.has(codePoint)) continue;
      let times = recent.get(codePoint);
      if (times == null) recent.set(codePoint, (times = []));
      times.push(keys[i].ms);
      if (times.length > readLetterWindow) times.shift();
      if (
        times.length >= readLetterMinimum &&
        times.reduce((sum, ms) => sum + ms, 0) <= most * times.length
      ) {
        left.delete(codePoint);
      }
    }
  }
  return letters.length > 0 && left.size === 0;
}

/** Whether Learn is past the beginner's letters, and its lessons come from Gutentype's engine. */
export function pastLetters(
  lesson: Lesson,
  results: readonly Result[],
  records: readonly TypedVerse[],
): boolean {
  return (
    lettersOnceUnlocked(lesson, results) ||
    lettersKnownInRead(
      lesson.letters,
      lesson.settings.get(lessonProps.targetSpeed),
      records,
    )
  );
}
