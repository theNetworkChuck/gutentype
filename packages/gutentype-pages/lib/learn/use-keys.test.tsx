import { mock, test } from "node:test";
import {
  type KeysSnapshot,
  type KeysStore,
  makeTypist,
  type TypedVerse,
} from "@gutentype/engine";
import { act, renderHook } from "@testing-library/react";
import { deepEqual, equal, isFalse, isTrue } from "rich-assert";
import { useKeys } from "./use-keys.ts";

const verse: TypedVerse = makeTypist({ seed: 1 }).verse(
  { pack: "bsb", book: "john", chapter: 11, verse: 35 },
  "Jesus wept.",
  1,
);

/** A record that is read when `open` is called. */
function slowStore() {
  let snapshot: KeysSnapshot = {
    owner: null,
    records: [],
    pending: true,
    temporary: false,
  };
  const listeners = new Set<() => void>();
  let open = () => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  const record = mock.fn();
  const store: KeysStore = {
    load: () => opened,
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    record,
    setOwner: () => opened,
    unsent: async () => [],
    markSent: async () => {},
    merge: async () => {},
    clear: async () => {},
    settled: () => opened,
  };
  const publish = (records: readonly TypedVerse[]) => {
    snapshot = { ...snapshot, records, pending: false };
    for (const listener of listeners) listener();
  };
  return { store, open, publish, record };
}

test("Learn shows no lesson until the record of Read is read, and writes nothing to it", async () => {
  const { store, open, publish, record } = slowStore();
  const { result, unmount } = renderHook(() => useKeys(store));
  isFalse(result.current.settled);
  await act(async () => {
    publish([]);
    open();
  });
  isTrue(result.current.settled);
  deepEqual(result.current.records, []);
  equal(record.mock.callCount(), 0);
  unmount();
});

test("what this browser holds is enough, while the account's copy is still on its way", () => {
  const { store, publish } = slowStore();
  const { result, unmount } = renderHook(() => useKeys(store));
  act(() => publish([verse]));
  isTrue(result.current.settled);
  deepEqual(result.current.records, [verse]);
  unmount();
});

test("a record that never comes does not keep the person from Learn", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { store } = slowStore();
  const { result, unmount } = renderHook(() => useKeys(store));
  act(() => t.mock.timers.tick(2999));
  isFalse(result.current.settled);
  act(() => t.mock.timers.tick(1));
  isTrue(result.current.settled);
  unmount();
});
