import {
  type EngineLesson,
  type IndexedVerse,
  spotId,
  type VerseIndex,
} from "@gutentype/engine";
import { Lesson, type LessonKeys } from "@keybr/lesson";
import { type KeyStatsMap } from "@keybr/result";

/**
 * Four whole verses for one weak spot, on Keybr's practice screen, a verse at a time. Every text it gives is a verse of
 * the engine's lesson, and it holds the lesson's reason, so the screen cannot show the one without the other (ISC-154).
 * It knows nothing of Read's rows or the keystroke record, and changes neither (ISC-155).
 */
export class VerseLesson extends Lesson {
  readonly engine: EngineLesson;
  /** How often the spot occurs in the four verses, 0 where the index does not say. */
  readonly occurrences: number;
  readonly #base: Lesson;
  readonly #typed = new Set<number>();
  #at = -1;

  constructor(base: Lesson, engine: EngineLesson, index: VerseIndex) {
    super(base.settings, base.keyboard, base.model);
    this.#base = base;
    this.engine = engine;
    this.occurrences = countOccurrences(engine, index);
  }

  override get letters() {
    return this.#base.letters;
  }

  override update(keyStatsMap: KeyStatsMap): LessonKeys {
    return this.#base.update(keyStatsMap);
  }

  /** The next verse not typed yet. Keybr asks after each finished text, and when one is skipped. */
  override generate(): string {
    const { verses } = this.engine;
    for (let i = 1; i <= verses.length; i++) {
      const next = (this.#at + i) % verses.length;
      if (!this.#typed.has(next)) {
        this.#at = next;
        break;
      }
    }
    return this.verse.text;
  }

  /** The place in the lesson of the verse on the screen. */
  get at(): number {
    return Math.max(this.#at, 0);
  }

  get verse(): IndexedVerse {
    return this.engine.verses[this.at];
  }

  isTyped(index: number): boolean {
    return this.#typed.has(index);
  }

  /** The verse on the screen was typed to its end. True once all of them are. */
  finishVerse(): boolean {
    this.#typed.add(this.at);
    return this.#typed.size === this.engine.verses.length;
  }
}

function countOccurrences(
  { spot, verses }: EngineLesson,
  index: VerseIndex,
): number {
  return (index.bySpot[spotId(spot.spot)] ?? []).reduce(
    (sum, [i, count]) =>
      verses.some((verse) => isSame(verse, index.verses[i]))
        ? sum + count
        : sum,
    0,
  );
}

const isSame = (a: IndexedVerse, b: IndexedVerse) =>
  a.book === b.book && a.chapter === b.chapter && a.verse === b.verse;
