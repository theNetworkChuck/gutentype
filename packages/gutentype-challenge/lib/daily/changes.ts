import { isLocalDate, localDate } from "./dates.ts";

type Listener = (dates: readonly string[]) => void;

function openChannel(name: string) {
  try {
    return new BroadcastChannel(name);
  } catch {
    // Some browsers deny messaging along with storage.
    return undefined;
  }
}

/** Same-page listeners share a clock. Only dates cross the tab boundary. */
export class Changes {
  readonly #listeners = new Set<Listener>();
  #channel?: BroadcastChannel;
  #timer?: ReturnType<typeof setTimeout>;
  #date?: string;

  constructor(private readonly name: string) {}

  subscribe(listener: Listener) {
    this.#listeners.add(listener);
    if (this.#listeners.size === 1) {
      this.#channel = openChannel(this.name);
      if (this.#channel) {
        this.#channel.onmessage = ({ data }) => {
          if (Array.isArray(data) && data.every(isLocalDate))
            this.#notify(data);
        };
      }
      this.#date = localDate();
      this.#schedule();
      globalThis.window?.addEventListener("focus", this.#schedule);
    }
    return () => {
      this.#listeners.delete(listener);
      if (!this.#listeners.size) {
        clearTimeout(this.#timer);
        this.#channel?.close();
        this.#channel = undefined;
        globalThis.window?.removeEventListener("focus", this.#schedule);
      }
    };
  }

  #schedule = () => {
    clearTimeout(this.#timer);
    const now = new Date();
    const date = localDate(now);
    const midnight = new Date(now).setHours(24, 0, 0, 0);
    this.#timer = setTimeout(this.#schedule, midnight - now.getTime());
    if (this.#date !== date) {
      this.#date = date;
      this.#notify([]);
    }
  };

  publish(dates: readonly string[], temporary: boolean) {
    if (!temporary) {
      const channel = this.#channel ?? openChannel(this.name);
      channel?.postMessage(dates);
      if (!this.#channel) channel?.close();
    }
    this.#notify(dates);
  }

  #notify(dates: readonly string[]) {
    for (const listener of this.#listeners) {
      try {
        listener(dates);
      } catch {
        // A failing view cannot reject a committed write or silence other views.
      }
    }
  }
}
