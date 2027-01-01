import { clsx } from "clsx";
import { type ReactNode, useEffect, useSyncExternalStore } from "react";
import { type VerseSource } from "./contract.ts";
import { localDate } from "./daily/dates.ts";
import { streak } from "./daily/streak.ts";
import {
  accountOfPage,
  type DaysStore,
  daysStore,
  goalOfSettings,
  useDays,
} from "./days/store.ts";
import { GoalBar } from "./goal-bar.tsx";
import { goalCopy } from "./goal-copy.ts";
import { useVersesToday } from "./verses-today.ts";

/**
 * Every page that shows or adds to today calls this with Keybr's settings, where the goal lives, so that the goal is
 * known before a minute is counted, and with where the verses come from, which count too. The goal-met notice lasts until the page that calls it is left.
 */
export function useDailyGoal(
  settings: { toJSON(): unknown },
  verses: VerseSource | null = null,
  store: DaysStore = daysStore,
): void {
  const goal = goalOfSettings(settings.toJSON());
  useEffect(() => {
    void store.load();
    void store.setGoal(goal);
  }, [goal, store]);
  useEffect(() => store.seen, [store]);
  useVersesToday(verses, store);
}

export type TodayProps = {
  readonly id?: string;
  /** On Learn's own typing screens: see `GoalBar`. */
  readonly learn?: boolean;
  readonly store?: DaysStore;
};

/**
 * Today, at the foot of a typing screen: the goal bar and the streak on one line. The moment the minutes typed here
 * reach the goal the line says so, in a band of the same height, so nothing moves and the keys stay in the text. It
 * has no props that change, so a keystroke never draws it. Nothing at all with the goal switched off.
 */
export function TodayLine({
  id,
  learn,
  store = daysStore,
}: TodayProps): ReactNode {
  const view = useDays(store);
  const reached = useSyncExternalStore(
    store.subscribe,
    store.reached,
    store.reached,
  );
  const { current } = streak(view.days, view.goal);
  const now = !view.pending && view.goal !== 0 && reached === localDate();
  return (
    <>
      {view.pending ? (
        <div className="gt-today" data-gt="today" aria-busy="true" />
      ) : (
        view.goal != null &&
        view.goal > 0 && (
          <div
            id={id}
            className={clsx("gt-today", now && "gt-today--now")}
            data-gt="today"
            data-streak={current}
            data-now={now}
          >
            <GoalBar view={view} learn={learn} />
            <span className="gt-today__streak">{goalCopy.streak(current)}</span>
          </div>
        )
      )}
      <span className="gt-sr" aria-live="polite" data-gt="goal-met">
        {now && goalCopy.reached(current)}
      </span>
      <DaysNotice store={store} />
    </>
  );
}

/** What a person has to know about where today's typing goes: nothing, unless it is not kept or the page is old. */
export function DaysNotice({
  store = daysStore,
}: {
  readonly store?: DaysStore;
}): ReactNode {
  const { moved, temporary } = useDays(store);
  const email = accountOfPage()?.email;
  return (
    <>
      {temporary && (
        <p className="gt-today__note" data-gt="days-temporary">
          {goalCopy.temporary}
        </p>
      )}
      {moved && (
        <p className="gt-today__note" data-gt="days-moved">
          <b>{goalCopy.movedTitle}.</b>{" "}
          {email == null ? goalCopy.movedGuest : goalCopy.movedTyping(email)}{" "}
          <button
            type="button"
            className="gt-chipbtn"
            onClick={() => {
              window.location.reload();
            }}
          >
            {goalCopy.reload}
          </button>
        </p>
      )}
    </>
  );
}

/**
 * Today beside Continue on the front page: the streak in words, over the goal bar. Until the days are read the same
 * lines stand there empty, as the server draws them (gutentype-server/lib/front.tsx), so nothing jumps.
 */
export function TodaySide({ store = daysStore }: TodayProps): ReactNode {
  const view = useDays(store);
  // The goal is read after the days. A page that is out of date may never hear of one.
  if (view.pending || (view.goal == null && !view.moved)) {
    return (
      <div className="gt-side" data-gt="today-side" aria-busy="true">
        <p className="gt-side__streak">{"\u00a0"}</p>
        <div className="gt-goal">
          <span className="gt-label">{"\u00a0"}</span>
          <div className="gt-goal__bar" aria-hidden="true" />
        </div>
      </div>
    );
  }
  const { current, longest } = streak(view.days, view.goal);
  return (
    <>
      {view.goal != null && view.goal > 0 && (
        <div className="gt-side" data-gt="today-side" data-streak={current}>
          <p className="gt-side__streak">
            {current > 0
              ? goalCopy.daysInARow(current)
              : longest > 0
                ? goalCopy.longest(longest)
                : goalCopy.noStreak}
          </p>
          <GoalBar view={view} />
        </div>
      )}
      <DaysNotice store={store} />
    </>
  );
}
