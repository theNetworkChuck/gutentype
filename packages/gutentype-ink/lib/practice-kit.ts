/*
 * Re-exports Keybr's practice UI, state, and text-input primitives from @gutentype/ink (whose package.json already
 * carries these dependencies in the frozen lockfile) so @gutentype/pages' practice swaps can import them cleanly
 * without modifying any package.json.
 */
export * from "@keybr/lesson-ui";
export { Controls } from "@keybr/page-practice/lib/practice/Controls.tsx";
export { KeyExtendedDetails } from "@keybr/page-practice/lib/practice/KeyExtendedDetails.tsx";
export { PracticeTour } from "@keybr/page-practice/lib/practice/PracticeTour.tsx";
export * from "@keybr/page-practice/lib/practice/state/index.ts";
export { views } from "@keybr/page-practice/lib/views.tsx";
export * from "@keybr/textinput";
export * from "@keybr/textinput-events";
export * from "@keybr/textinput-ui";
