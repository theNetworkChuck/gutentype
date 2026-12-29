import * as content from "@gutentype/content";
import { loadBook, type Pack } from "@gutentype/content";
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

/** The books the index takes its verses from, which are loaded for it already: nothing more is fetched. */
const versesOf = async (pack: Pack): Promise<readonly string[]> =>
  (
    await Promise.all(pack.info.books.map(({ id }) => loadBook(pack, id)))
  ).flatMap(({ chapters }) => chapters.flat());

export type VerseIndexState =
  | { readonly state: "loading"; readonly index: null }
  | { readonly state: "failed"; readonly index: null }
  | {
      readonly state: "ready";
      readonly index: VerseIndex;
      /** Every verse of the pack, to say how much more often a lesson has its spot. */
      readonly bible: readonly string[];
    };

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
    Promise.all([load(pack), versesOf(pack)]).then(
      ([index, bible]) => set({ state: "ready", index, bible }),
      () => set({ state: "failed", index: null }),
    );
    return () => {
      left = true;
    };
  }, [pack, load]);
  return state;
}
