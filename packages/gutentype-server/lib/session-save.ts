import { type SessionOptions, type Store } from "@fastr/middleware-session";

const wrapped = new WeakSet<Store>();

/** Two saves of the same session closer than this say the same: the second only moves its 14 days by seconds. */
const sameSeconds = 60;

/**
 * Makes the session store skip a save that changes nothing. Keybr saves a session on every request, under a lock that
 * gives up after three tries and answers 500, so many presses of the sign-in button at one moment failed each other
 * though each found the session already signed in (double-press.ts).
 */
export function skipSameSaves({ store }: SessionOptions): void {
  if (store == null || store === "cookie" || wrapped.has(store)) {
    return;
  }
  wrapped.add(store);
  const save = store.store.bind(store);
  store.store = async (id, session) => {
    const saved = await store.load(id);
    if (
      saved != null &&
      saved.expires != null &&
      session.expires != null &&
      Math.abs(session.expires - saved.expires) < sameSeconds &&
      JSON.stringify(saved.data) === JSON.stringify(session.data)
    ) {
      return;
    }
    await save(id, session);
  };
}
