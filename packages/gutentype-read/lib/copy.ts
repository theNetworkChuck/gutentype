/*
 * Every interface string the Read track shows, in one place for the ISC-46 string audit. Plain product copy: the
 * book, chapter and translation labels are the only scripture framing, nothing devotional, no nudges.
 */
import { type Summary } from "./progress/rows.ts";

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
  noStatsYet: "No verses typed yet",
  wpm: (cpm: number) => `${Math.round(cpm / 5)} wpm`,
  percent: (accuracy: number) => `${(accuracy * 100).toFixed(1)}%`,
  verseStats: (cpm: number, accuracy: number) =>
    `${(cpm / 5).toFixed(1)} a minute · ${Math.round(accuracy * 100)}%`,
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
