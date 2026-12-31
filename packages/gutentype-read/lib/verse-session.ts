import { type BookText, type Pack } from "@gutentype/content";
import {
  cappedStats,
  recordVerse,
  replay,
  type TypedVerse,
} from "@gutentype/engine";
import {
  Feedback,
  type LineList,
  TextInput,
  type TextInputSettings,
  textInputSettings,
} from "@keybr/textinput";
import { type IInputEvent } from "@keybr/textinput-events";
import { type VerseRef, type VerseRow } from "./progress/rows.ts";

export type ChapterVerse = {
  readonly verse: number;
  /** The pack's stored text, unchanged; `""` for an omitted verse. */
  readonly text: string;
  /** The translation leaves this verse out (BSB has 16): shown as such and never offered for typing. */
  readonly omitted: boolean;
};

/** Every verse of a chapter in order, exactly as the pack stores it (ISC-19). Empty for a chapter that does not exist. */
export function chapterVerses(
  book: BookText,
  pack: Pack,
  chapter: number,
): ChapterVerse[] {
  const verses = book.chapters[chapter - 1];
  if (verses == null) return [];
  return verses.map((text, index) => ({
    verse: index + 1,
    text,
    omitted: text === "" || pack.isOmitted(book.id, chapter, index + 1),
  }));
}

/** Phones can send coded keydowns, and a laptop can have a touch screen. */
function primaryTouch(): boolean {
  try {
    return (
      globalThis.matchMedia?.("(hover: none) and (pointer: coarse)").matches ??
      false
    );
  } catch {
    return false;
  }
}

/**
 * One verse on Keybr's TextInput: the stored text is handed over unchanged (TextInput normalizes only when it
 * compares a keystroke, so curly quotes are typed as straight ones), and the moment the last character lands the
 * verse's row is made from Keybr's makeStats (ISC-15). There is no clock: speed comes from the keystroke times, with a
 * stop counted as 5 seconds (ISC-196).
 */
export class VerseSession {
  readonly ref: VerseRef;
  readonly text: string;
  readonly textInput: TextInput;
  #row: VerseRow | null = null;
  readonly #wrong = new Map<number, string>();

  constructor(
    ref: VerseRef,
    text: string,
    settings: TextInputSettings = textInputSettings,
  ) {
    if (text === "") {
      throw new Error("An omitted verse is never offered for typing");
    }
    this.ref = ref;
    this.text = text;
    this.textInput = new TextInput(text, settings);
  }

  get lines(): LineList {
    return this.textInput.lines;
  }

  get completed(): boolean {
    return this.textInput.completed;
  }

  /** The finished verse's row, once. */
  get row(): VerseRow | null {
    return this.#row;
  }

  onInput(event: IInputEvent):
    | {
        readonly feedback: Feedback | null;
        readonly row: null;
        readonly record: null;
      }
    | {
        readonly feedback: Feedback;
        readonly row: VerseRow;
        readonly record: TypedVerse | null;
      } {
    if (this.textInput.completed) {
      return { feedback: null, row: null, record: null };
    }
    const pos = this.textInput.pos;
    const feedback = this.textInput.onInput(event);
    // Keybr keeps the typo flag, but forgets the actual key when the typist recovers.
    if (event.inputType === "clearWord") {
      for (const index of this.#wrong.keys()) {
        if (index >= this.textInput.pos) this.#wrong.delete(index);
      }
    } else if (feedback === Feedback.Failed && !this.#wrong.has(pos)) {
      this.#wrong.set(
        pos,
        event.inputType === "appendLineBreak"
          ? " "
          : String.fromCodePoint(event.codePoint),
      );
    } else if (
      feedback === Feedback.Recovered &&
      this.textInput.pos > pos + 1
    ) {
      // For an auto-recovered skip, Keybr uses the next hit for both steps.
      const steps = this.textInput.steps;
      if (
        steps[pos].timeStamp === steps[pos + 1].timeStamp &&
        this.#wrong.get(pos) === String.fromCodePoint(steps[pos + 1].codePoint)
      ) {
        this.#wrong.delete(pos);
      }
    }
    if (this.textInput.completed && this.#row == null) {
      const ts = Date.now();
      let record: TypedVerse | null = null;
      try {
        record = recordVerse(
          { ...this.ref, ts },
          primaryTouch(),
          this.text,
          this.textInput.steps,
          this.#wrong,
        );
      } catch {
        // A timing the recorder cannot represent still finishes the verse.
      }
      // The row has its own record's numbers, so nothing that replays the record can disagree with it.
      const { speed, accuracy } =
        record != null ? replay(record) : cappedStats(this.textInput.steps);
      this.#row = { ...this.ref, speed, accuracy, ts };
      return { feedback, row: this.#row, record };
    }
    return { feedback, row: null, record: null };
  }
}
