import {
  type KeysSnapshot,
  type KeysStore,
  keysStore,
} from "@gutentype/engine";
import { useEffect, useState, useSyncExternalStore } from "react";

/** How long Learn waits for the record before it goes on with what it has. */
const patienceMs = 3000;

/** Resolves once the store has read everything there is to read. */
async function loaded(store: KeysStore): Promise<void> {
  await store.load();
  if (store.getSnapshot().pending) {
    await new Promise<void>((resolve) => {
      const stop = store.subscribe(() => {
        if (!store.getSnapshot().pending) {
          stop();
          resolve();
        }
      });
    });
  }
}

/** The keystroke record of Read. Learn only ever reads it (ISC-155, ISC-158). */
export function useKeys(store: KeysStore = keysStore): {
  readonly records: KeysSnapshot["records"];
  /** The record was read, or took too long. Never false again, so a lesson being typed is not taken away. */
  readonly settled: boolean;
} {
  const { records } = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot,
  );
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    let left = false;
    const done = () => {
      if (!left) setSettled(true);
    };
    loaded(store).then(done, done);
    const timer = window.setTimeout(done, patienceMs);
    return () => {
      left = true;
      window.clearTimeout(timer);
    };
  }, [store]);
  return { records, settled };
}
