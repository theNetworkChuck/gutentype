import { type CalendarDay, longDate, shortDate } from "./calendar.ts";

/*
 * Every string of Profile's streak and calendar, in one place for the string audits (ISC-115, ISC-116). A day is named
 * for what was typed on it; nothing here says that one was missed.
 */

const minutesWords = (count: number) =>
  count === 0
    ? "less than a minute"
    : `${count} ${count === 1 ? "minute" : "minutes"}`;

export const streakCopy = {
  title: "Streak",
  loading: "Reading your days",
  /** In place of a number, or of the day under the calendar, while the account's days are not known. */
  unknown: "Not loaded",
  notRead:
    "The server did not answer, so the days and the streak kept with your account cannot be shown.",
  askAgain: "Try again",
  signedOut:
    "You are signed out in this browser, so the days and the streak kept with your account cannot be shown. Load the page again and sign in to see them.",
  calendar: "The last twelve weeks",
  weekdays: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  today: "Today",
  met: "goal met",
  short: "typed, short of the goal",
  /** In place of `short` where no goal was set. */
  typed: "typed",
  none: "no typing",
  current: "Current streak",
  longest: "Longest streak",
  total: "Days met",
  days: (count: number) => (count === 1 ? "day" : "days"),
  inTotal: "in total",
  /** The band: after the number. */
  dayStreak: "day streak",
  goalOff: "The daily goal is off, so no streak is counted.",
  keys: "Arrow keys go from day to day.",
  temporary:
    "This browser is not letting the site save anything right now, so today's typing may not be kept.",
} as const;

/** What a day is, in words: "goal met, 32 minutes". */
export function dayWords(day: CalendarDay, goal: number): string {
  const { state, minutes, noGoal } = day;
  switch (state) {
    case "met":
      return `${streakCopy.met}, ${minutesWords(minutes)}`;
    case "short":
      return `${noGoal || goal === 0 ? streakCopy.typed : streakCopy.short}, ${minutesWords(minutes)}`;
    default:
      return streakCopy.none;
  }
}

/** "Monday, December 28, 2026: goal met, 32 minutes". */
export const dayLabel = (day: CalendarDay, goal: number): string =>
  `${longDate(day.date)}${day.today ? " (today)" : ""}: ${dayWords(day, goal)}`;

/** The number in a day's corner, with the month on the first day of one. */
export const dayNumber = (day: CalendarDay, first: boolean): string =>
  day.today
    ? streakCopy.today
    : first || day.date.endsWith("-01")
      ? shortDate(day.date)
      : String(Number(day.date.slice(-2)));

/** Under the number, where there is room. */
export const dayMinutes = ({ state, minutes }: CalendarDay): string =>
  state !== "met" && state !== "short"
    ? ""
    : minutes === 0
      ? "<1 min"
      : `${minutes} min`;
