import * as content from "@gutentype/content";
import { type Pack } from "@gutentype/content";
import { type VerseIndex } from "@gutentype/engine";
import { useEffect, useState } from "react";

type LoadVerseIndex = (pack: Pack) => Promise<VerseIndex>;

/** The pack's verse index, its own chunk, from the site's own files. */
const loadVerseIndex: LoadVerseIndex = async (pack) => {
  const { loadVerseIndex: load } = content as { loadVerseIndex?: unknown };
  if (typeof load !== "function") {
    throw new Error("This build has no verse index");
  }
  return await (load as LoadVerseIndex)(pack);
};

export type VerseIndexState =
  | { readonly state: "loading"; readonly index: null }
  | { readonly state: "failed"; readonly index: null }
  | { readonly state: "ready"; readonly index: VerseIndex };

const loading: VerseIndexState = { state: "loading", index: null };

export function useVerseIndex(
  pack: Pack,
  load: LoadVerseIndex = loadVerseIndex,
): VerseIndexState {
  const [state, setState] = useState(loading);
  useEffect(() => {
    let left = false;
    const set = (state: VerseIndexState) => {
      if (!left) setState(state);
    };
    set(loading);
    load(pack).then(
      (index) => set({ state: "ready", index }),
      () => set({ state: "failed", index: null }),
    );
    return () => {
      left = true;
    };
  }, [pack, load]);
  return state;
}
