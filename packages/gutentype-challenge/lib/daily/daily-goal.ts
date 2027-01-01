import { type DailyFunctions } from "./contract.ts";
import { isLocalDate, localDate } from "./dates.ts";

/** Minutes that make a day count for someone who types no verse in Read, as in Learn, unless they set their own. */
export const defaultGoal = 10;
/** Different verses finished in Read that make a day count, however long they took (ISC-213). */
export const verseGoal = 5;
export const maxMinutes = 1440;

export function isGoal(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= 120
  );
}

export const createReadTimer: DailyFunctions["createReadTimer"] = () => {
  let last: number | undefined;
  return (timeStamp) => {
    if (
      !Number.isFinite(timeStamp) ||
      timeStamp < 0 ||
      (last != null && timeStamp <= last)
    ) {
      return 0;
    }
    const gap = last == null ? 0 : timeStamp - last;
    last = timeStamp;
    return Math.min(gap, 10_000);
  };
};

export const updateDay: DailyFunctions["updateDay"] = (
  previous,
  today,
  goal,
  elapsedMs,
) => {
  if (
    !isLocalDate(today) ||
    !isGoal(goal) ||
    !Number.isFinite(elapsedMs) ||
    elapsedMs < 0
  ) {
    throw new RangeError();
  }
  let day = previous?.date === today ? previous : undefined;
  // The caller keeps disabled time separately. Never move those minutes
  // into a positive-goal row, or increase an earned row while disabled.
  if (goal === 0 && day?.met) return day;
  if (goal > 0 && day?.goal === 0) {
    if (!elapsedMs) return day;
    day = undefined;
  }
  // Sum integer microseconds so repeated fractional gaps land exactly on the goal.
  const perMinute = 60_000_000;
  const total =
    Math.round((day?.minutes ?? 0) * perMinute) + Math.round(elapsedMs * 1000);
  if (total === 0) return null;
  const minutes = Math.min(total / perMinute, maxMinutes);
  return {
    date: today,
    minutes,
    // The setting can change again. A win keeps its original target.
    goal: day?.met ? day.goal : goal,
    met: day?.met === true || (goal > 0 && minutes >= goal),
  };
};

export const dailyGoal: DailyFunctions["dailyGoal"] = (
  days,
  goal,
  today = localDate(),
) => {
  if (goal == null) return { goal: 0, minutes: 0, value: 0, met: false };
  const day = days.find(
    (row) => row.date === today && (goal === 0 || row.goal > 0),
  );
  const minutes = day?.minutes ?? 0;
  const met = goal > 0 && (day?.met === true || minutes >= goal);
  return {
    goal: goal > 0 && day?.met ? day.goal : goal,
    minutes,
    met,
    value: goal === 0 ? 0 : met ? 1 : minutes / goal,
  };
};
