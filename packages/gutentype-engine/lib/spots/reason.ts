import { type SentencePattern, type Spot } from "./catalogue.ts";
import { type Sample } from "./judge.ts";
import { type Bucket } from "./reading.ts";

const patterns: Record<SentencePattern, string> = {
  "word-start": "first letters of words were",
  "after-comma": "keys after a comma were",
  "after-period": "capitals after a period were",
  "quote-marks": "quote marks were",
  "last-third": "last thirds of long verses were",
};

/** What a spot is compared with, to follow "than": its own past, or the person's other typing of its kind. */
export function compared(
  { level, value }: Spot,
  against: "own-past" | "own-kind",
  samples: readonly Sample[],
): string {
  if (against === "own-past") {
    if (level === "pattern") return `your own ${patterns[value]}`;
    if (level === "symbol" && value === "capitals")
      return "your own capitals were";
    if (level === "symbol" && value === "punctuation")
      return "your own punctuation was";
    return `your own “${value}” was`;
  }
  const [kind, size] = mostly(samples).split(" ");
  switch (kind) {
    case "word":
      return `your other words of ${size} ${size === "1" ? "letter" : "letters"}`;
    case "capital":
      return level === "letter" ? "your other letters" : "your other capitals";
    case "mark":
      return size === "shift"
        ? "your other marks typed with Shift"
        : "your other punctuation";
    default:
      return "your other letters";
  }
}

/** The kind that most of its keys are of. */
function mostly(samples: readonly Sample[]): Bucket {
  const keys = new Map<Bucket, number>();
  for (const { parts } of samples) {
    for (const [bucket, part] of parts)
      keys.set(bucket, (keys.get(bucket) ?? 0) + part.keys);
  }
  return [...keys].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
}
