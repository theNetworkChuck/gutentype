import { gutentypeProps } from "@gutentype/content";
import { type Settings } from "@keybr/settings";

/** To the letter lessons: from the first letters the first time, and from where the person was after that. */
export function toLetters(settings: Settings, now: number): Settings {
  return settings
    .set(gutentypeProps.letters, true)
    .set(
      gutentypeProps.lettersSince,
      settings.get(gutentypeProps.lettersSince) || now,
    );
}

export function toCoach(settings: Settings): Settings {
  return settings.set(gutentypeProps.letters, false);
}
