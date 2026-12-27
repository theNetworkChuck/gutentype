import { Pack } from "@gutentype/content";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { countBible, findNextVerse } from "./bible-count.ts";
import {
  type TypedVerse,
  type UseBibleView,
  type VerseSource,
} from "./contract.ts";

type Rows = {
  readonly rows: readonly TypedVerse[];
  readonly pending: boolean;
};

/** One value for as long as no pack's view changes, as `useSyncExternalStore` asks. */
function snapshotOf(source: VerseSource): () => Rows {
  let views: ReturnType<VerseSource["view"]>[] = [];
  let last: Rows = { rows: [], pending: true };
  return () => {
    const now = [...Pack.ALL].map((pack) => source.view(pack.id));
    if (
      now.length !== views.length ||
      now.some((view, i) => view !== views[i])
    ) {
      views = now;
      const rows = now.flatMap((view) => view.rows);
      // Signed in, a pack stays loading until the account answers; what this browser holds is shown before that.
      last = {
        rows,
        pending: rows.length === 0 && now.some((view) => view.loading),
      };
    }
    return last;
  };
}

/** The counter and where Continue goes, live: a finished verse shows in every part at once. */
export const useBibleView: UseBibleView = (source, pack) => {
  useEffect(() => {
    for (const { id } of Pack.ALL) {
      void source.load(id);
    }
  }, [source]);
  const snapshot = useMemo(() => snapshotOf(source), [source]);
  const { rows, pending } = useSyncExternalStore(
    source.subscribe,
    snapshot,
    snapshot,
  );
  return useMemo(
    () => ({
      count: countBible(rows, pack),
      next: findNextVerse(rows, pack),
      pending,
    }),
    [rows, pending, pack],
  );
};
