/*
 * Every string about the daily goal and the days a person typed, in one place for the string audits (ISC-115). Facts
 * only: nothing here says that a day was missed or a streak was lost.
 */

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

export const goalCopy = {
  /** The goal bar before the goal is met. */
  minutesToday: (minutes: number, goal: number) =>
    `${minutes} of ${plural(goal, "minute", "minutes")} today`,
  /** After the mark, once it is met. */
  met: "Goal met",
  minutesTyped: (minutes: number) =>
    `${plural(minutes, "minute", "minutes")} today`,
  /** On the account page, over the sentence, for a person who agreed before it named days. */
  askTitle: "Keep your typing days with your account",
  askNow:
    "Until you agree, the days you typed and your minutes stay in this browser, and signing out removes them from it.",
  agree: "I agree",
} as const;
