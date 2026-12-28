import {
  createReadTimer,
  type DaysStore,
  daysStore,
} from "@gutentype/challenge";

/**
 * The time typed in Read, one gap between two keys of a verse at a time (ISC-103). A keystroke only adds a number up:
 * the store hears of it once a second, when a verse is done or left, and when the page is.
 */
export class VerseMinutes {
  readonly #store: DaysStore;
  readonly #everyMs: number;
  #gap = createReadTimer();
  #elapsedMs = 0;
  #endedAt = 0;
  #timer: ReturnType<typeof setTimeout> | null = null;

  constructor(store: DaysStore = daysStore, everyMs = 1000) {
    this.#store = store;
    this.#everyMs = everyMs;
  }

  /** The time stamp of the key's own event. */
  key(timeStamp: number): void {
    this.#elapsedMs += this.#gap(timeStamp);
    this.#endedAt = Date.now();
    this.#timer ??= setTimeout(this.flush, this.#everyMs);
  }

  /** Another verse, or the same one from its start: the time in between is not typing. */
  begin(): void {
    this.flush();
    this.#gap = createReadTimer();
  }

  flush = (): void => {
    if (this.#timer != null) clearTimeout(this.#timer);
    this.#timer = null;
    const elapsedMs = this.#elapsedMs;
    this.#elapsedMs = 0;
    if (elapsedMs > 0) void this.#store.add(elapsedMs, this.#endedAt);
  };
}
