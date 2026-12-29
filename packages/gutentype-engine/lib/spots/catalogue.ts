export const sentencePatterns = {
  "word-start": "The start of a word",
  "after-comma": "The key after a comma",
  "after-period": "The capital after a period",
  "quote-marks": "Quote marks",
  "last-third": "The last third of a long verse",
} as const;

export type SentencePattern = keyof typeof sentencePatterns;

export const spotLevels = {
  letter: "Letters",
  word: "Words",
  pattern: "Sentence patterns",
  symbol: "Capitals and punctuation",
} as const;

/** Letters and words use lowercase. Symbols are one key, "capitals", or "punctuation". */
export type Spot =
  | { readonly level: "letter" | "word" | "symbol"; readonly value: string }
  | { readonly level: "pattern"; readonly value: SentencePattern };

/** Stable across display name changes. Used by the verse index as well as the list. */
export const spotId = ({ level, value }: Spot): string => `${level}:${value}`;

export function spotName({ level, value }: Spot): string {
  switch (level) {
    case "letter":
      return `The letter ${value}`;
    case "word":
      return `The word “${value}”`;
    case "pattern":
      return sentencePatterns[value];
    case "symbol":
      if (value === "capitals") return "Capital letters";
      if (value === "punctuation") return "Punctuation";
      return `The ${value} key`;
  }
}
