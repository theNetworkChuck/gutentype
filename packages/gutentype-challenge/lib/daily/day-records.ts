import { type DailyFunctions, type DayRecord } from "./contract.ts";
import { isGoal, maxMinutes } from "./daily-goal.ts";
import { isLocalDate } from "./dates.ts";

// No historical backfill. A deployment may supply a later launch date.
export const firstDailyDate = "2026-12-27";
export const maxDayRecords = 3700;

/** A date can be ahead of the local clock after travelling west. Keep it on disk. */
export function isStoredDay(value: unknown): value is DayRecord {
  if (value == null || typeof value !== "object" || Array.isArray(value))
    return false;
  const keys = Object.keys(value);
  if (
    keys.length !== 4 ||
    !["date", "minutes", "goal", "met"].every((key) => keys.includes(key))
  ) {
    return false;
  }
  const { date, minutes, goal, met } = value as Partial<DayRecord>;
  return (
    isLocalDate(date) &&
    typeof minutes === "number" &&
    minutes >= 0 &&
    minutes <= maxMinutes &&
    isGoal(goal) &&
    typeof met === "boolean" &&
    (goal > 0 || !met)
  );
}

export const isDayRecord: DailyFunctions["isDayRecord"] = (
  value,
  today,
  firstDay = firstDailyDate,
): value is DayRecord =>
  isLocalDate(today) &&
  isLocalDate(firstDay) &&
  isStoredDay(value) &&
  value.goal > 0 &&
  value.date >= firstDay &&
  value.date <= today;

export const isDayRecordBatch: DailyFunctions["isDayRecordBatch"] = (
  value,
  today,
  firstDay = firstDailyDate,
): value is DayRecord[] => {
  if (
    !Array.isArray(value) ||
    value.length > maxDayRecords ||
    !isLocalDate(today) ||
    !isLocalDate(firstDay)
  )
    return false;
  const dates = new Set<string>();
  for (const day of value) {
    if (!isDayRecord(day, today, firstDay) || dates.has(day.date)) return false;
    dates.add(day.date);
  }
  return true;
};

/** Never sum overlapping totals. Break ties by goal so either merge order agrees. */
export const mergeDayRecords: DailyFunctions["mergeDayRecords"] = (a, b) => {
  const days = new Map<string, DayRecord>();
  for (const { date, minutes, goal, met } of [...a, ...b]) {
    const have = days.get(date);
    if (have == null) {
      days.set(date, { date, minutes, goal, met });
      continue;
    }
    const win =
      minutes > have.minutes || (minutes === have.minutes && goal > have.goal);
    const selected = win ? goal : have.goal;
    const earned = met || have.met;
    days.set(date, {
      date,
      minutes: Math.max(minutes, have.minutes),
      goal: selected === 0 && earned ? Math.max(goal, have.goal) : selected,
      met: earned,
    });
  }
  return [...days.values()].sort((x, y) => x.date.localeCompare(y.date));
};
