import {
  booleanProp,
  itemProp,
  numberProp,
  Settings,
  stringProp,
} from "@keybr/settings";
import { Pack } from "./pack.ts";

/** Settings Gutentype adds beside Keybr's. They sync for signed-in people through Keybr's settings store. */
export const gutentypeProps = {
  /** The active translation; an unknown id falls back to BSB. */
  pack: itemProp("gutentype.pack", Pack.ALL, Pack.BSB),
  /** Day 1 of Bible in a Year, YYYY-MM-DD in the person's own time; empty for someone who has not joined. */
  year: stringProp("gutentype.year", "", { maxLength: 10 }),
  /** Learn is on the letter lessons again, for someone past the letters who asked for them. */
  letters: booleanProp("gutentype.letters", false),
  /** When they first asked: the letters are unlocked by the lessons since then. Kept while they are with the coach. */
  lettersSince: numberProp("gutentype.lettersSince", 0, { min: 0 }),
} as const;

export function activePack(settings: Settings): Pack {
  return settings.get(gutentypeProps.pack);
}

/** The pack in a raw settings object, such as the page data the server sends (signed-out: always BSB). */
export function activePackFromJson(json: unknown): Pack {
  if (json == null || typeof json !== "object") return Pack.BSB;
  return new Settings(json as any).get(gutentypeProps.pack);
}
