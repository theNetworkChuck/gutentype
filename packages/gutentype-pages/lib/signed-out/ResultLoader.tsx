import { untilSignedOut } from "@gutentype/pages/lib/signed-out/storage.ts";
import { LoadingProgress, usePageData } from "@keybr/pages-shared";
import { useLoader } from "@keybr/result-loader/lib/internal/loader.ts";
import { ResultProvider } from "@keybr/result-loader/lib/internal/ResultProvider.tsx";
import { openResultStorage } from "@keybr/result-loader/lib/internal/storage.ts";
import { type ReactNode, useMemo } from "react";

/**
 * Swapped in for Keybr's `keybr-result-loader/lib/ResultLoader.tsx` (ISC-111): a page made for someone who has signed
 * out since opens, with what was typed signed out in this browser, where Keybr's shows an error in place of the page.
 */
export function ResultLoader({
  children,
}: {
  readonly children: ReactNode;
}): ReactNode {
  const { id } = usePageData().publicUser;
  const storage = useMemo(() => {
    const guest = openResultStorage({ type: "private", userId: null });
    return id == null
      ? guest
      : untilSignedOut(
          openResultStorage({ type: "private", userId: id }),
          guest,
        );
  }, [id]);
  const state = useLoader(storage);
  return state.type === "loading" ? (
    <LoadingProgress total={state.total} current={state.current} />
  ) : (
    <ResultProvider storage={storage} initialResults={state.results}>
      {children}
    </ResultProvider>
  );
}

ResultLoader.displayName = "GutentypeResultLoader";
