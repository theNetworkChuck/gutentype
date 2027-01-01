import { Pack } from "@gutentype/content";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { countBible, findNextVerse, versesTyped } from "./bible-count.ts";
import {
  type BibleView,
  type TypedVerse,
  type UseBibleView,
  type VerseSource,
} from "./contract.ts";
import { readServed } from "./served.ts";

type Rows = {
  /** None until every translation's are in: a part of them would be a wrong number. */
  readonly rows: readonly TypedVerse[];
  readonly state: "loading" | "failed" | "complete";
};

/** One value for as long as nothing to show changes, as `useSyncExternalStore` asks. */
function snapshotOf(source: VerseSource): () => Rows {
  let views: ReturnType<VerseSource["view"]>[] = [];
  let last: Rows = { rows: [], state: "loading" };
  return () => {
    const now = [...Pack.ALL].map((pack) => source.view(pack.id));
    if (
      now.length !== views.length ||
      now.some((view, i) => view !== views[i])
    ) {
      views = now;
      const state = now.some((view) => view.loading)
        ? "loading"
        : now.some((view) => view.failed)
          ? "failed"
          : "complete";
      if (state === "complete") {
        last = { rows: now.flatMap((view) => view.rows), state };
      } else if (state !== last.state) {
        last = { rows: [], state };
      }
    }
    return last;
  };
}

/**
 * The counter and where Continue goes, live: a finished verse shows in every part at once. Until this browser's verses
 * of every translation and, signed in, the account's are read, it is what the server counted, or pending.
 */
export const useBibleView: UseBibleView = (source, pack) => {
  useEffect(() => {
    for (const { id } of Pack.ALL) {
      void source.load(id);
    }
  }, [source]);
  const snapshot = useMemo(() => snapshotOf(source), [source]);
  const { rows, state } = useSyncExternalStore(
    source.subscribe,
    snapshot,
    snapshot,
  );
  return useMemo((): BibleView => {
    const rest = {
      complete: state === "complete",
      failed: state === "failed",
      retry: () => {
        source.retry?.();
      },
    };
    if (rest.complete) {
      return {
        count: countBible(rows, pack),
        next: findNextVerse(rows, pack),
        typed: versesTyped(rows, pack),
        pending: false,
        ...rest,
      };
    }
    const served = readServed(source.served?.() ?? null, pack);
    return served != null
      ? { ...served, pending: false, ...rest }
      : { count: countBible([], pack), next: null, pending: true, ...rest };
  }, [source, rows, state, pack]);
};
