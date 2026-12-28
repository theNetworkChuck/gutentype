import { type ReactNode } from "react";

/**
 * The server's page, for the app to show while it reads the language and the settings: the first thing it draws takes
 * the place of everything in `root`, and a progress bar there would be a blank page for a frame. Null when the server
 * drew nothing. Call it before the app is rendered.
 */
export function servedPage(root: Element): ReactNode {
  if (root.childElementCount === 0) return null;
  const nodes = [...root.childNodes];
  // One function for the life of the page, so that the same nodes go from one loader's place to the next one's.
  const show = (place: HTMLElement | null) => {
    place?.append(...nodes);
  };
  return <div ref={show} style={{ display: "contents" }} />;
}
