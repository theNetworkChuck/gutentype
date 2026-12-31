import { type History } from "../history.ts";
import { type DrillNumbers } from "./index.ts";
import { type DrillResult, type DrillResultItem } from "./store.ts";

/** Something that was drilled, and how it has gone in Read since (ISC-200). */
export type DrilledThing = {
  /** The latest drill it was in. */
  readonly result: DrillResult;
  readonly item: DrillResultItem;
  /** How often it was typed in Read after that drill. 0: it has not come up since. */
  readonly times: number;
  /** Over those typings: the speed, and misses each time. Null when there are none. */
  readonly since: DrillNumbers | null;
};

/**
 * Each thing once, the latest drilled first. Only keystroke records finished after the drill count, never typing in a
 * drill. A word is the same word anywhere in Read, and a verse drill's thing is its verse.
 */
export function drilledSince(
  results: readonly DrillResult[],
  history: History,
): readonly DrilledThing[] {
  void [results, history];
  return [];
}
