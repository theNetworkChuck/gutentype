import { accountOfPage } from "@gutentype/challenge";
import {
  type KeysSnapshot,
  type KeysStore,
  keysStore,
  openKeys,
} from "@gutentype/engine";
import { useEffect, useState, useSyncExternalStore } from "react";

/** How long Learn waits for the record, the account's copy included, before it goes on with what it has. */
const patienceMs = 3000;

/** The keystroke record of Read, whose it is on this page. Learn only ever reads it (ISC-155, ISC-158). */
export function useKeys(store: KeysStore = keysStore): {
  readonly records: KeysSnapshot["records"];
  /** There is something to go by: the record was read, or took too long. */
  readonly settled: boolean;
} {
  const { records, owner, pending } = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot,
  );
  const [account] = useState(accountOfPage);
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    let left = false;
    const done = () => {
      if (!left) setOpened(true);
    };
    openKeys(account, store).then(done, done);
    const timer = window.setTimeout(done, patienceMs);
    return () => {
      left = true;
      window.clearTimeout(timer);
    };
  }, [store, account]);
  // What this browser holds of the account is enough: nobody waits for the server's copy as well.
  const held =
    !pending && records.length > 0 && owner === (account?.id ?? null);
  return { records, settled: opened || held };
}
