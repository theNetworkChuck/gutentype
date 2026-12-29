import { countLesson, markLessonsCounted } from "@gutentype/content";
import { type Result } from "@keybr/result";

const verses = new WeakSet<Result>();

/** Whether `result` is one verse of a lesson typed on this page, and so not a lesson of its own. */
export const isVerse = (result: Result): boolean => verses.has(result);

/**
 * The anonymous count of one lesson of several verses (ISC-76). Every verse is a Learn result, and the counters of the
 * page take each result for a lesson; here a verse sends nothing, and the lesson sends one count when it ends, of the
 * speed and the accuracy over all its verses. A lesson left before its end sends none.
 */
export class LessonCount {
  #length = 0;
  #time = 0;
  #errors = 0;

  /** Call it before the result is added to the Learn results, so that the page's counters find it counted. */
  add(result: Result, done: boolean): void {
    verses.add(result);
    if (result.validate()) {
      this.#length += result.length;
      this.#time += result.time;
      this.#errors += result.errors;
    }
    if (done && this.#time > 0) {
      countLesson({
        timeStamp: result.timeStamp,
        speed: this.#length / (this.#time / 60_000),
        accuracy: (this.#length - this.#errors) / this.#length,
      });
    }
    markLessonsCounted(result.timeStamp);
  }
}
