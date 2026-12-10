/*
 * Swapped in for Keybr's keybr-themes/lib/index.ts, for the preload list alone: the faces the first paint, the charts
 * and the typing line draw with.
 *
 * Only the server reads the list, so the browser's scripts carry no trace of it; replacements-check.sh takes instead that
 * the original's own words are gone: replacementMarker = "GutentypeInkPreload"
 * replacementAbsent = "open-sans-400italic.latin.woff2"
 */
export * from "@keybr/themes/lib/fonts/index.ts";
export * from "@keybr/themes/lib/themes/index.ts";

export const preload = {
  styles: ["/assets/styles.css"],
  fonts: [
    "/assets/InterVariable.woff2",
    "/assets/IBMPlexMono-Medium-Latin1.woff2",
    "/assets/IBMPlexMono-SemiBold-Latin1.woff2",
    "/assets/shantell-sans-700.latin.woff2",
  ],
} as const;
