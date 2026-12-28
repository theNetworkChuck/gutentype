import {
  dailyGoal,
  type DayRecord,
  type LocalDate,
  localDate,
} from "@gutentype/challenge";

/** ISC-107. */
export const calendarWeeks = 12;

export type DayState = "met" | "short" | "none";

export type CalendarDay = {
  readonly date: LocalDate;
  /** Null for a day that has not come yet. */
  readonly state: DayState | null;
  /** Whole minutes, as the goal bar counts them. */
  readonly minutes: number;
  /** Typed with the daily goal switched off, so there was nothing to be short of. */
  readonly noGoal: boolean;
  readonly today: boolean;
};

const dayMs = 86_400_000;

/** Calendar arithmetic on the date alone: no time zone and no 23-hour day gets into it. */
export const addDays = (date: LocalDate, days: number): LocalDate =>
  new Date(Date.parse(date) + days * dayMs).toISOString().slice(0, 10);

const weekday = (date: LocalDate) => new Date(date).getUTCDay();

const format = (options: Intl.DateTimeFormatOptions) => {
  const { format } = new Intl.DateTimeFormat("en-US", {
    ...options,
    timeZone: "UTC",
  });
  return (date: LocalDate) => format(new Date(date));
};

/** "Monday, December 28, 2026". */
export const longDate = format({ dateStyle: "full" });
/** "Dec 28". */
export const shortDate = format({ month: "short", day: "numeric" });

/**
 * The last twelve weeks, Sunday to Saturday, the last of them the one today is in. A day without a record is one
 * without typing, so days from before records began are too.
 */
export function calendar(
  days: readonly DayRecord[],
  goal: number,
  today: LocalDate = localDate(),
): readonly (readonly CalendarDay[])[] {
  const records = new Map(days.map((day) => [day.date, day]));
  // After a flight west the last day typed can be tomorrow's: the streak counts it, so it is shown.
  const tomorrow = addDays(today, 1);
  const last = records.has(tomorrow) ? tomorrow : today;
  const start = addDays(last, -weekday(last) - 7 * (calendarWeeks - 1));
  const dayAt = (date: LocalDate): CalendarDay => {
    const day = records.get(date);
    const minutes = day?.minutes ?? 0;
    // Today is judged as the goal bar and the streak judge it: by the goal of now.
    const met =
      day?.met === true || (date === today && dailyGoal(days, goal, today).met);
    return {
      date,
      state: date > last ? null : met ? "met" : minutes > 0 ? "short" : "none",
      minutes: Math.floor(minutes),
      noGoal: day?.goal === 0,
      today: date === today,
    };
  };
  return Array.from({ length: calendarWeeks }, (_, week) =>
    Array.from({ length: 7 }, (_, i) => dayAt(addDays(start, week * 7 + i))),
  );
}
