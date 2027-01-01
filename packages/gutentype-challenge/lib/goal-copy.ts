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
  versesToday: (verses: number, goal: number) =>
    `${verses} of ${plural(goal, "verse", "verses")} today`,
  versesTyped: (verses: number) => `${plural(verses, "verse", "verses")} today`,
  /** After the mark, once it is met. */
  met: "Goal met",
  minutesTyped: (minutes: number) =>
    `${plural(minutes, "minute", "minutes")} today`,
  /** Beside the goal bar on the typing screens. */
  streak: (days: number) => `Streak: ${plural(days, "day", "days")}`,
  /** Read aloud the moment the goal is met. */
  reached: (days: number) =>
    `Goal met. Streak: ${plural(days, "day", "days")}.`,
  /** On the front page. */
  daysInARow: (days: number) => `${plural(days, "day", "days")} in a row`,
  longest: (days: number) => `Longest streak: ${plural(days, "day", "days")}`,
  noStreak: "No streak yet",
  /** Under the typing while the browser refuses to store anything. */
  temporary:
    "This browser is not saving your typing time, so today's minutes here are lost when you leave or reload the page.",
  /** On the account page, over the sentence, for a person who agreed before it named days. */
  askTitle: "Keep your typing days with your account",
  askNow:
    "Until you agree, the days you typed and your minutes stay in this browser, and signing out removes them from it.",
  agree: "I agree",
  /** On the account page while the server has not said whether this person has agreed. */
  notKnown:
    "The server has not told us yet whether your typing days are kept with it too.",
  /** On the account page when `leave` has erased nothing: why, then what the two buttons do. */
  unsent: {
    "unsent today":
      "Today's typing from this browser has not reached your account.",
    "unsent":
      "Some of your typing from this browser has not reached your account.",
    "unsure":
      "The server did not answer, so we cannot tell whether your typing from this browser has reached your account.",
  },
  ifYouSignOut:
    "If you sign out now, it is removed from this browser and cannot be brought back. If you stay signed in, this browser keeps it and sends it when it can. Time typed with the daily goal switched off is never sent.",
  ifYouSignOutUnasked:
    "If you sign out now, it is removed from this browser and cannot be brought back. If you stay signed in, this browser keeps it, and sends it once you agree below. Time typed with the daily goal switched off is never sent.",
  stay: "Stay signed in",
  signOutAnyway: "Sign out anyway",
  /** After signing out or deleting the account, when the browser would not remove its copy. */
  eraseAgain:
    "This browser did not let us remove its copy of your typing days. We try again the next time you open this site here, before any day is shown. To remove it now, clear this site's data in your browser's settings.",
  /** The page was loaded for one person, and another tab has signed in or out since, or the session ran out. */
  movedTitle: "This page is out of date",
  moved: (email: string) =>
    `Either this browser is no longer signed in as ${email}, because another tab signed in or out or your session ran out, or the site was updated after this page was loaded. Load the page again to go on.`,
  /** The same on the typing screens, where an update of the site cannot be the cause. */
  movedTyping: (email: string) =>
    `This browser is no longer signed in as ${email}: another tab signed in or out, or your session ran out. Load the page again to see who is signed in now.`,
  movedGuest:
    "Someone has signed in in another tab since this page was loaded. Load the page again to see who is signed in now.",
  reload: "Load the page again",
} as const;
