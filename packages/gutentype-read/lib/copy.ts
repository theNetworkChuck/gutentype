/*
 * Every interface string the Read track shows, in one place for the ISC-46 string audit. Plain product copy: the
 * book, chapter and translation labels are the only scripture framing, nothing devotional, no nudges.
 */
import {
  asShown,
  type Comparison,
  type Lever,
  type Mark,
  type Pair,
  type ScoreSpan,
  type Stretch,
  type Way,
} from "@gutentype/engine";
import { type Summary } from "./progress/rows.ts";

/** `97.3`, from characters a minute, rounded as the engine rounds when it says whether a mark is met. */
export const speedText = (cpm: number): string =>
  asShown("speed", cpm).toFixed(1);

/** `97.3%`, from a fraction. */
export const percentText = (accuracy: number): string =>
  `${asShown("accuracy", accuracy).toFixed(1)}%`;

const plural = (count: number, one: string, many = `${one}s`): string =>
  `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;

export const missText = (count: number): string =>
  plural(count, "miss", "misses");

export const readCopy = {
  indexTitle: "Read",
  indexIntro:
    "Type a book of the Bible verse by verse. There is no timer; stop whenever you like and pick up at the next verse.",
  booksLabel: "Books",
  oldTestament: "Old Testament",
  newTestament: "New Testament",
  featured: "Featured",
  chaptersLabel: "Chapters",
  versesLabel: "Verses",
  allBooks: "All books",
  punctuationHint:
    "Type a plain ' or \" for curly quotes and a plain - for any dash.",
  startAt: (book: string) => `Start ${book}`,
  /** On a book's tile, where there is no room for "done": a screen reader is told it. */
  chapters: (done: number, total: number) =>
    `${done} of ${total} ${total === 1 ? "chapter" : "chapters"}`,
  versesTyped: (typed: number, total: number) =>
    `${typed} of ${total} verses typed`,
  /** On a book page, when some of the book was typed in the other translation. */
  typedInPack: (typed: number, total: number, short: string) =>
    `${typed} of ${total} verses typed in the ${short}`,
  /** On the page of a book the counter has as finished and the active translation does not: why there is no card. */
  finishedAcross: (book: string) =>
    `${book} is finished, across translations. The share card is for a book typed in one translation.`,
  finishedIn: (book: string, translation: string) =>
    `${book} is finished in the ${translation}. The share card shows when you read in that translation.`,
  /** Of a chapter the counter has as finished and the active translation does not: its page, and the book's page. */
  chapterTypedIn: (chapter: string, translation: string) =>
    `${chapter} is already typed in the ${translation} and counts toward the whole Bible.`,
  chapterTypedAcross: (chapter: string) =>
    `${chapter} is already typed, across translations, and counts toward the whole Bible.`,
  doneIn: (shorts: readonly string[]) => `Done in ${shorts.join(" + ")}`,
  done: "Done",
  notStarted: "Not started",
  verseCount: (total: number) => `${total} ${total === 1 ? "verse" : "verses"}`,
  inProgress: (typed: number, total: number) => `${typed} of ${total} verses`,
  chapterTitle: (book: string, chapter: number) => `${book} ${chapter}`,
  chapterLink: (chapter: number) => `Chapter ${chapter}`,
  previousChapter: "Previous chapter",
  nextChapter: "Next chapter",
  backToBook: (book: string) => `${book}: all chapters`,
  chapterDone: (book: string, chapter: number) => `${book} ${chapter} is done.`,
  resultLabel: (book: string, chapter: number) => `How ${book} ${chapter} went`,
  drillWords: (count: number) =>
    count === 1 ? "Drill this word" : `Drill these ${count} words`,
  goOn: (book: string, chapter: number, verse: number) =>
    `Go on to ${book} ${chapter}${verse > 1 ? `:${verse}` : ""}`,
  verseLabel: "Verse",
  verseNumber: (verse: number) => `Verse ${verse}`,
  tapToType: "Tap here to type",
  /** While it is not known which verse is next. */
  pickVerse: "Press a verse’s number to type it now.",
  typeVerse: (verse: number) => `Type verse ${verse}`,
  typed: "Typed",
  notInTranslation: "Not in this translation",
  speed: "Words a minute",
  accuracy: "Accuracy",
  keysRight: "Keys right",
  noStatsYet: "No verses typed yet",
  wpm: (cpm: number) => `${Math.round(cpm / 5)} wpm`,
  percent: (accuracy: number) => `${(accuracy * 100).toFixed(1)}%`,
  verseStats: (cpm: number, accuracy: number) =>
    `${speedText(cpm)} a minute · ${percentText(accuracy)}`,
  loading: "Loading…",
  loadFailed: "This book could not be loaded. Reload the page to try again.",
  noSuchBook: (book: string, translation: string) =>
    `There is no book "${book}" in the ${translation}.`,
  noSuchChapter: (book: string, chapter: string) =>
    `${book} has no chapter ${chapter}.`,
  nextVerse: (book: string, chapter: number, verse: number) =>
    `Next verse to type: ${book} ${chapter}:${verse}`,
  shareTitle: "Book finished",
  shareLabel: "The card you can share",
  downloadPng: "Download the card",
  downloading: "Drawing…",
  downloadFailed: "The image could not be made in this browser.",
  copyLink: "Copy the link",
  pickNextBook: "Pick the next book",
  linkCopied: "Link copied",
  copyFailed: "Copy the link below",
  shareLink: "Share link",
  shareLinkNote:
    "The link holds only what the card shows, how far along each book is included: no name, no email, no account.",
  shareInvalid:
    "This share link is missing something, so there is no card to show.",
  typeABook: "Type a book",
} as const;

const leverText = (lever: Lever, numbers: Pair): string =>
  lever === "accuracy"
    ? percentText(numbers.accuracy)
    : speedText(numbers.speed);

/** The words of the mark a chapter is typed for (ISC-203). None of them scolds, and none is about time running. */
export const markText = {
  label: "Type this chapter for",
  accuracy: "Accuracy",
  speed: "Speed",
  none: "Type this chapter for accuracy or for speed.",
  lever: (lever: Lever) => `For ${lever}`,
  /** `98% right or better`, `faster than 97.3`. */
  at({ lever, at, above }: Mark): string {
    const value = asShown(lever, at);
    if (lever === "accuracy") {
      return above ? `more than ${value}% right` : `${value}% right or better`;
    }
    // Without a finished chapter there is none to be faster than.
    if (value === 0) return "any speed, until you finish a chapter";
    const speed = value.toFixed(1);
    return above ? `faster than ${speed}` : `${speed} or faster`;
  },
  soFar: (lever: Lever, numbers: Pair | null) =>
    numbers == null
      ? "nothing typed yet"
      : `${leverText(lever, numbers)} so far`,
  met: "mark met",
  notMet: "mark not met",
  chapter: (met: boolean, lever: Lever, numbers: Pair) =>
    `${met ? "made it" : "did not make it"}, at ${leverText(lever, numbers)}`,
} as const;

/** Some verses against others, in the words of a sentence, with both pairs of numbers. */
function against(now: Stretch, others: Stretch, which: string): string {
  const speed = asShown("speed", now.speed) - asShown("speed", others.speed);
  const right =
    asShown("accuracy", now.accuracy) - asShown("accuracy", others.accuracy);
  // Under half a word a minute is not a difference to name.
  const level = Math.abs(speed) < 0.5;
  const fast = level ? "as fast as" : speed > 0 ? "faster than" : "slower than";
  const misses =
    right === 0
      ? "with as many misses"
      : right > 0
        ? "with fewer misses"
        : "with more misses";
  const joint =
    !level && right !== 0 && speed > 0 !== right > 0 ? "but" : "and";
  return (
    `${fast} the ${which} (${speedText(now.speed)} against ${speedText(others.speed)}), ` +
    `${joint} ${misses} (${percentText(now.accuracy)} against ${percentText(others.accuracy)})`
  );
}

/** The words of a finished chapter's result (ISC-193). */
export const resultText = {
  speedWay: {
    same: "same as usual",
    up: "faster than usual",
    down: "slower than usual",
  } satisfies Record<Way, string>,
  accuracyWay: {
    same: "same as usual",
    up: "fewer misses than usual",
    down: "more misses than usual",
  } satisfies Record<Way, string>,
  how(
    compared: Comparison | null,
    missed: number | null,
    verses: number,
  ): string {
    const speed = {
      same: "as fast as usual",
      up: "faster than usual",
      down: "slower than usual",
    };
    const accuracy = {
      same: "with the usual misses",
      up: "with fewer misses",
      down: "with more misses",
    };
    const went =
      compared == null
        ? "Nothing was typed before it, so there is no usual to compare it with yet"
        : `You typed it ${speed[compared.speed.way]}, ${accuracy[compared.accuracy.way]}`;
    if (missed == null) return `${went}.`;
    const keys = missed === 0 ? "no missed keys" : plural(missed, "missed key");
    return `${went}${compared == null ? ". It has" : ":"} ${keys} in ${plural(verses, "verse")}.`;
  },
  /** Under a chapter of which the history does not hold every verse. */
  leftOut: (counted: number, typed: number) =>
    `These numbers are from ${counted} of its ${plural(typed, "verse")}. Typing on a touch screen, or faster than hands can, is left out.`,
  usual: (value: string) => `Your usual is ${value}.`,
  noUsual: "No usual yet.",
  verseByVerse: "Verse by verse",
  usualSpeed: "your usual speed",
  mostMisses: "most misses",
  verseAt: (
    verse: string,
    {
      speed,
      missed,
    }: { readonly speed: number; readonly missed: number | null },
  ) =>
    `${verse}: ${speedText(speed)} words a minute${missed == null ? "" : `, ${missText(missed)}`}`,
  worst: (verses: readonly (readonly [verse: string, missed: number])[]) =>
    verses
      .map(([verse, missed]) => `${verse}, ${missText(missed)}`)
      .join(" · "),
  noMisses: "No verse has a missed key.",
  missesUnknown: "The misses of each verse are not known.",
  score: (from: number | null, to: number, latest: boolean) =>
    from == null
      ? `Your score ${latest ? "starts" : "started"} at ${to}`
      : `Your score${latest ? "" : " then"}: ${from}${from === to ? "" : ` to ${to}`}`,
  moved: (by: number) =>
    by === 0 ? "no change" : `${by > 0 ? "up" : "down"} ${Math.abs(by)}`,
  /** The verses that came in against the ones they pushed out, or against those before while none is pushed out. */
  why({ came, left }: ScoreSpan, usual: Stretch | null): string {
    const others = left ?? usual;
    if (others == null) return "It is worked out from these verses alone.";
    const these =
      came.verses === 1 ? "This verse was" : `These ${came.verses} verses were`;
    if (left != null) {
      const older =
        left.verses === 1 ? "older one" : `${left.verses} older ones`;
      const they = came.verses === 1 ? "it" : "they";
      return `${these} ${against(came, others, `${older} ${they} replaced`)}.`;
    }
    const before =
      others.verses === 1 ? "one before" : `${others.verses} before`;
    return `${these} ${against(came, others, before)}. None is pushed out until you have 100.`;
  },
  whyLink: "Why the score moves",
  words: "The words that cost you most",
  lost: (ms: number) => `${(ms / 1000).toFixed(1)} seconds lost`,
  noWords: "No word here lost you much time.",
  /** Without a keystroke record nothing is known of a word (ISC-192). */
  noKeys:
    "This browser does not have your keystrokes for this chapter, so it cannot say which words.",
  keepKeys: "Keep your keystrokes",
  someKeys: (recorded: number, verses: number) =>
    `From the ${recorded} of ${verses} verses with keystrokes in this browser.`,
} as const;

export function summaryText(summary: Summary | null): {
  readonly speed: string;
  readonly accuracy: string;
} {
  if (summary == null) {
    return { speed: "–", accuracy: "–" };
  }
  return {
    speed: (summary.speed / 5).toFixed(1),
    accuracy: `${Math.round(summary.accuracy * 100)}%`,
  };
}
