import {
  doing,
  type History,
  keptStore,
  trend,
  type WeekGoal,
  weekGoal,
  weekOf,
} from "@gutentype/engine";
import { useMemo, useSyncExternalStore } from "react";
import { type Coach } from "./coach.ts";

/*
 * What more than one part of Learn says from the same history, worked out once for it: the note and the closed rows are
 * drawn together, and a history can hold the whole Bible.
 */

function once<T>(work: (history: History, today: number) => T) {
  const kept = new WeakMap<
    History,
    { readonly today: number; readonly value: T }
  >();
  return ({ view: { history }, today }: Coach): T => {
    let found = kept.get(history);
    if (found?.today !== today) {
      found = { today, value: work(history, today) };
      kept.set(history, found);
    }
    return found.value;
  };
}

export const trendOf = once((history) => trend(history));
export const doingOf = once(doing);

/** The goal of the week the page is opened in: the one kept for it, or else the one its rows give. */
export function useWeekGoal({
  view: { rows, history, owner },
  today,
}: Coach): WeekGoal {
  const week = weekOf(today);
  const goalNow = () => keptStore.goal(owner, week);
  const kept = useSyncExternalStore(keptStore.subscribe, goalNow, goalNow);
  return useMemo(
    () => kept ?? weekGoal(rows, history.facts, today),
    [kept, rows, history, today],
  );
}
