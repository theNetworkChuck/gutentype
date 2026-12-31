import { formatCount } from "../copy.ts";

const ordinal = new Intl.PluralRules("en-US", { type: "ordinal" });
const suffix: Partial<Record<Intl.LDMLPluralRule, string>> = {
  one: "st",
  two: "nd",
  few: "rd",
};
const nth = (place: number) =>
  formatCount(place) + (suffix[ordinal.select(place)] ?? "th");

const rankVerses = (remaining: number) =>
  `${formatCount(remaining)}${remaining === 25 ? "" : " more"} ${remaining === 1 ? "verse" : "verses"}`;

/** The readout's words, kept separate from the challenge and streak (ISC-115). */
export const scoreCopy = {
  label: "Gutentype score",
  pending: "Reading your verses",
  unavailable: "Not available",
  keyboard: (remaining: number) =>
    remaining >= 25
      ? "A score needs a keyboard. Type a verse in Read."
      : `A score needs a keyboard. Type ${rankVerses(remaining)} in Read.`,
  waiting: (remaining: number) =>
    remaining >= 25
      ? "Type a verse in Read on a keyboard."
      : `Type ${rankVerses(remaining)} in Read on a keyboard.`,
  fromVerses: (count: number) =>
    `from ${formatCount(count)} ${count === 1 ? "verse" : "verses"}`,
  toRank: (remaining: number) => `${rankVerses(remaining)} to be ranked`,
  why: "Why it moved",
  place: (place: number, ranked: number) =>
    `${nth(place)} of ${formatCount(ranked)} people`,
  wouldBe: (place: number, ranked: number) =>
    `Would be ${nth(place)} of ${formatCount(ranked + 1)}.`,
  signIn: "Sign in to be ranked",
  best: (best: number) => `Best ${formatCount(best)}`,
  leaderboard: "Leaderboard",
} as const;
