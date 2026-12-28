import { type DaysStore, daysStore } from "@gutentype/challenge";
import {
  lessonsAfter,
  newestTimeStamp,
} from "@gutentype/profile/lib/LessonSpeedCounter.tsx";
import { useResults } from "@keybr/result";
import { useEffect, useRef } from "react";

/**
 * Adds the time of each Learn lesson finished on this page to today (ISC-103, ISC-104). The results the page loads with
 * were counted when they were typed.
 */
export function LearnMinutes({
  store = daysStore,
}: {
  readonly store?: DaysStore;
}): null {
  const { results } = useResults();
  const seen = useRef(newestTimeStamp(results));
  useEffect(() => {
    for (const { time, timeStamp } of lessonsAfter(results, seen.current)) {
      seen.current = timeStamp;
      void store.add(time, timeStamp);
    }
  }, [results, store]);
  return null;
}
