import { type BookMark } from "../contract.ts";
import { challengeCopy, formatCount } from "../copy.ts";

/*
 * Every string of Bible in a Year, in one place for the string audits (ISC-116, ISC-221). Facts only: a day still open
 * is open, and nothing counts days missed.
 */
export const yearCopy = {
  title: "Bible in a Year",
  /** On the front page and at the top of `/year` for someone who has not joined. */
  offer:
    "Type the whole Bible in 365 days: some of the Old Testament and some of the New each day, about 85 verses. The day you join is Day 1.",
  optional: "Your streak does not depend on it: 5 verses a day keep that.",
  see: "See the plan",
  join: "Join today",
  dayOf: (day: number, days: number) => `Day ${day} of ${days}`,
  day: (day: number) => `Day ${day}`,
  verses: (typed: number, total: number) => challengeCopy.verses(typed, total),
  daysDone: (done: number, days: number) =>
    `${formatCount(done)} of ${formatCount(days)} days done`,
  dayDone: (day: number) => `Day ${day} is done`,
  allDone: "All 365 days are done",
  /** The button to the day's next verse. */
  startAt: challengeCopy.startAt,
  continueAt: challengeCopy.continueAt,
  /** In Read, once this chapter's part of the day is typed. */
  next: (part: string) => `Next: ${part}`,
  open: "Still open",
  more: (days: number) => `and ${days} more`,
  plan: "The 365 days",
  mark: challengeCopy.mark satisfies Record<BookMark, string>,
  leave: "Leave Bible in a Year",
  leaveAsk:
    "Leave? Every verse you typed stays counted. Your start date goes, so joining again begins at Day 1.",
  leaveYes: "Leave",
  leaveNo: "Stay",
} as const;
