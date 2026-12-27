import { setTimeout as delay } from "node:timers/promises";
import { HttpError } from "@fastr/errors";
import {
  type SessionOptions,
  type Store,
  type StoredSession,
} from "@fastr/middleware-session";

const wrapped = new WeakSet<Store>();

/** Two saves of the same session closer than this say the same: the second only moves its 14 days by seconds. */
const sameSeconds = 60;

const lockWaitMs = 3000;
const lockStepMs = 100;

const sameData = (a: StoredSession | null, b: StoredSession): boolean =>
  a != null && JSON.stringify(a.data) === JSON.stringify(b.data);

const sameTime = (a: StoredSession | null, b: StoredSession): boolean =>
  a?.expires != null &&
  b.expires != null &&
  Math.abs(a.expires - b.expires) < sameSeconds;

/**
 * Makes the session store skip a save that changes nothing. Keybr saves a session on every request, under a lock that
 * gives up after three tries and answers 500, so many presses of the sign-in button at one moment failed each other
 * though each found the session already signed in (double-press.ts). A save that cannot get the lock is dropped when it
 * would only move the 14 days; one that has something to say tries on for a while, and then the person is told.
 */
export function skipSameSaves({ store }: SessionOptions): void {
  if (store == null || store === "cookie" || wrapped.has(store)) {
    return;
  }
  wrapped.add(store);
  const save = store.store.bind(store);
  store.store = async (id, session) => {
    const saved = await store.load(id);
    if (sameData(saved, session) && sameTime(saved, session)) {
      return;
    }
    const giveUpAt = Date.now() + lockWaitMs;
    for (;;) {
      try {
        return await save(id, session);
      } catch (err: any) {
        if (err?.name !== "LockFileError") {
          throw err;
        }
        if (sameData(await store.load(id), session)) {
          return;
        }
        if (Date.now() >= giveUpAt) {
          throw new HttpError(503, "Busy", {
            cause: err,
            expose: true,
            description:
              "The server is busy and this could not be finished. Wait a minute, then try again.",
          });
        }
      }
      await delay(Math.random() * lockStepMs);
    }
  };
}
