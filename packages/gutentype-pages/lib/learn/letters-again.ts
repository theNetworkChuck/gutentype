import { gutentypeProps } from "@gutentype/content";
import { lettersUnlocked, type ScriptureLesson } from "@gutentype/lesson";
import { makeKeyStatsMap, type Result } from "@keybr/result";
import { type Settings } from "@keybr/settings";

/**
 * To the letter lessons: from where the person was, and from the first letters the first time or once they have been
 * through all of them (ISC-224).
 */
export function toLetters(
  settings: Settings,
  lesson: ScriptureLesson,
  results: readonly Result[],
  now: number,
): Settings {
  const since = settings.get(gutentypeProps.lettersSince);
  const again = lesson
    .everyResult(results)
    .filter(({ timeStamp }) => timeStamp >= since);
  const goesOn =
    since > 0 &&
    !lettersUnlocked(lesson.update(makeKeyStatsMap(lesson.letters, again)));
  return settings
    .set(gutentypeProps.letters, true)
    .set(gutentypeProps.lettersSince, goesOn ? since : now);
}

export function toCoach(settings: Settings): Settings {
  return settings.set(gutentypeProps.letters, false);
}
