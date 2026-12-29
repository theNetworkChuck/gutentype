import { makeStats, type Stats } from "@keybr/textinput";
import { type TypedVerse } from "./record.ts";

/** Rebuild the accepted steps. The first and last timestamps and every typo drive Read's row. */
export function replay({ keys }: Pick<TypedVerse, "keys">): Stats {
  let elapsed = 0;
  return makeStats(
    keys.map(({ expected, ms, wrong }) => {
      elapsed += ms;
      return {
        timeStamp: elapsed,
        codePoint: expected.codePointAt(0)!,
        timeToType: ms,
        typo: wrong !== undefined,
      };
    }),
  );
}
