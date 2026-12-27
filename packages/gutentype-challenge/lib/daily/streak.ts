import { type DailyFunctions } from "./contract.ts";
import { dailyGoal } from "./daily-goal.ts";
import { localDate } from "./dates.ts";

// ISO date-only strings parse at UTC midnight. Adjacent calendar dates are
// always one apart on this scale, even when local midnights are 23 or 25 hours apart.
const ordinal = (date: string) => Date.parse(date) / 86_400_000;

export const streak: DailyFunctions["streak"] = (
  days,
  goal,
  today = localDate(),
) => {
  if (goal == null || goal === 0) return { current: 0, longest: 0, total: 0 };
  const now = ordinal(today);
  const met = new Set<number>();
  for (const day of days) {
    if (day.met && day.goal > 0) {
      const date = ordinal(day.date);
      if (date <= now + 1) met.add(date);
    }
  }
  if (dailyGoal(days, goal, today).met) met.add(now);

  let current = 0;
  let longest = 0;
  // After westward travel the latest earned date can be tomorrow.
  const last = met.has(now + 1) ? now + 1 : met.has(now) ? now : now - 1;
  for (const start of met) {
    if (met.has(start - 1)) continue;
    let end = start;
    while (met.has(end + 1)) end++;
    const length = end - start + 1;
    longest = Math.max(longest, length);
    if (end === last) current = length;
  }
  return { current, longest, total: met.size };
};
