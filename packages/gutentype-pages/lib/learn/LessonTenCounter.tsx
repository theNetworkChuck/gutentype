import { countOnce } from "@gutentype/content";
import { useResults } from "@keybr/result";
import { useEffect, useRef } from "react";
import { crossesLessonTen } from "./helpers.ts";
import { isVerse } from "./lesson-count.ts";

/**
 * Sends the anonymous `lesson-ten` count the first time this browser's result count reaches ten (CONTRACTS § 4). A
 * verse of an engine lesson is a result and not a lesson, so typing one never sends it.
 */
export function LessonTenCounter() {
  const { results } = useResults();
  const count = results.filter((result) => !isVerse(result)).length;
  const before = useRef(count);
  useEffect(() => {
    if (crossesLessonTen(before.current, count)) {
      countOnce("lesson-ten");
    }
    before.current = count;
  }, [count]);
  return null;
}
