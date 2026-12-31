import { type ScoreView } from "@gutentype/challenge";
import { type HistoryView, type TypedVerse } from "@gutentype/engine";
import { type ScriptureLesson } from "@gutentype/lesson";

/** What the shell hands to the note and to every row. Everything they say comes from here. */
export type Coach = {
  /** Every verse typed in Read that this browser has the keystrokes of. */
  readonly records: readonly TypedVerse[];
  /** The history, whose it is, and whether it is all there yet. */
  readonly view: HistoryView;
  /** The translation being read, in `lesson.corpus.pack`, and the words no page shows, in `lesson.corpus.blocklist`. */
  readonly lesson: ScriptureLesson;
  /** When the page was opened. "Today" does not move while it is read. */
  readonly today: number;
  readonly score: ScoreView;
};

/** What each of the four rows is given. */
export type RowProps = {
  readonly coach: Coach;
  readonly open: boolean;
  readonly onToggle: () => void;
};
