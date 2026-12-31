/** Midnight at the start of the day a moment is in, by the browser's calendar, or of a day so many days from it. */
export function startOfDay(ts: number, days = 0): number {
  const day = new Date(ts);
  day.setHours(0, 0, 0, 0);
  if (days !== 0) day.setDate(day.getDate() + days);
  return day.getTime();
}

/** How many days these moments fall on. Moments in order are quick: the calendar is asked once a day. */
export function countDays(moments: Iterable<number>): number {
  const days = new Set<number>();
  let start = 0;
  let end = 0;
  for (const ts of moments) {
    if (ts < start || ts >= end) {
      start = startOfDay(ts);
      end = startOfDay(ts, 1);
      days.add(start);
    }
  }
  return days.size;
}
