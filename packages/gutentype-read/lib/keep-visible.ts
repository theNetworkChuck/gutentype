import { type RefObject, useCallback, useEffect, useRef } from "react";

type ViewportLike = Pick<VisualViewport, "offsetTop" | "height">;

function visibleArea({ offsetTop, height }: ViewportLike) {
  const bar = document.querySelector('[data-gt="nav"]');
  return {
    top: Math.max(offsetTop, bar?.getBoundingClientRect().bottom ?? offsetTop),
    bottom: offsetTop + height,
  };
}

/**
 * Before focus or while paused there is no cursor. Keep the box in view above the keyboard (ISC-61),
 * looking for the last typed character only when the box is too tall to fit.
 */
export function keepVisible(
  element: Element | null,
  viewport: ViewportLike | null = globalThis.visualViewport ?? null,
  scrollBy: (dy: number) => void = (dy) => window.scrollBy(0, dy),
  margin = 12,
  findCaret: () => Element | null = () => null,
): number {
  if (element == null || viewport == null) return 0;
  const rect = element.getBoundingClientRect();
  // The top bar stays put while the page scrolls, so what is under it counts as out of sight.
  const area = visibleArea(viewport);
  const top = area.top + margin;
  const bottom = area.bottom - margin;
  if (rect.top >= top && rect.bottom <= bottom) return 0;
  // Short enough to fit: line its bottom up with the visible bottom (or its top with the visible top when it is
  // above). Taller than the visible area: keep the caret's line visible (a long verse on a phone), or show the
  // top, where typing starts, when no character is typed yet.
  const fits = rect.height <= bottom - top;
  const caret = fits ? null : findCaret();
  let dy: number;
  if (fits) {
    dy = rect.bottom > bottom ? rect.bottom - bottom : rect.top - top;
  } else if (caret != null) {
    const c = caret.getBoundingClientRect();
    dy = c.bottom > bottom ? c.bottom - bottom : c.top < top ? c.top - top : 0;
  } else {
    dy = rect.top - top;
  }
  if (dy !== 0) scrollBy(dy);
  return dy;
}

/**
 * The last character typed so far in a Keybr text area: Keybr colors each typed character inline with its hit or
 * miss variable (the same inline styles gutentype-pages' error-mark shapes select on). Null before the first key.
 */
export function lastTypedChar(root: Element | null): Element | null {
  if (root == null) return null;
  let last: Element | null = null;
  for (const span of root.querySelectorAll("span")) {
    const style = span.getAttribute("style") ?? "";
    if (
      style.includes("--textinput--hit__color") ||
      style.includes("--textinput--miss__color")
    )
      last = span;
  }
  return last;
}

/** Use the caret's destination, even when it is still sliding there. An underline sits at the bottom of the line. */
export function centerLine(
  cursor: HTMLElement,
  viewport: ViewportLike,
  move: "place" | "wrap",
): void {
  const area = visibleArea(viewport);
  const origin = cursor.parentElement!.getBoundingClientRect().top;
  const { height } = cursor.getBoundingClientRect();
  const bottom = origin + parseFloat(cursor.style.top) + height;
  const lineHeight = Math.max(height, parseFloat(cursor.style.lineHeight) || 0);
  const visible = bottom - lineHeight >= area.top && bottom <= area.bottom;
  const top = bottom - lineHeight / 2 - (area.top + area.bottom) / 2;
  // Never slide a hidden line back into view or queue up several wraps when someone types faster than the scroll.
  const slide =
    move === "wrap" &&
    visible &&
    Math.round(Math.abs(top)) <= Math.ceil(lineHeight) &&
    !globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  // A slide goes whole pixels, and from half a pixel to the nearer one. The browser goes to the farther one, a frame
  // after the line has settled in the middle, and the next key then lands on a line that is still moving.
  const whole = Math.sign(top) * Math.ceil(Math.abs(top) - 0.5);
  window.scrollBy(
    slide ? { top: whole, behavior: "smooth" } : { top, behavior: "instant" },
  );
}

/** After the cursor has placed itself, skip layout reads while both the row and viewport are unchanged. */
export function useKeepVisible(
  ref: RefObject<Element | null>,
  enabled: boolean,
): (reason?: "key" | "place") => void {
  const row = useRef<string | null>(null);
  const follow = useCallback(
    (reason: "key" | "place" = "place") => {
      const box = ref.current;
      const viewport = globalThis.visualViewport;
      if (!enabled || box == null || viewport == null) return;
      // Ink's Cursor writes its destination inline before the parent's layout effect runs.
      const cursor = box.querySelector<HTMLElement>(".gt-typing-line > span");
      const next = cursor?.style.top || null;
      if (reason === "key" && row.current === next) return;
      const move = reason === "key" && row.current != null ? "wrap" : "place";
      row.current = next;
      if (cursor && next) {
        // The browser also scrolls to keep the focused textarea in view. If its zero-size wrapper stays on
        // the first line, the browser pulls a long verse back up there as soon as that line passes the bar.
        const input = box.querySelector("textarea")?.parentElement;
        if (input) input.style.insetBlockStart = next;
        centerLine(cursor, viewport, move);
      } else if (reason === "place") {
        keepVisible(box, viewport, undefined, undefined, () =>
          lastTypedChar(box),
        );
      }
    },
    [ref, enabled],
  );

  useEffect(() => {
    const viewport = globalThis.visualViewport;
    if (!enabled || viewport == null) return;
    let scale = viewport.scale;
    // Let the reader pan or zoom away. The next key recenters even if it stays on this row.
    const forgetRow = () => {
      row.current = null;
    };
    const resize = () => {
      if (viewport.scale !== scale) {
        scale = viewport.scale;
        forgetRow();
      } else {
        follow();
      }
    };
    viewport.addEventListener("resize", resize);
    viewport.addEventListener("scroll", forgetRow);
    return () => {
      viewport.removeEventListener("resize", resize);
      viewport.removeEventListener("scroll", forgetRow);
    };
  }, [enabled, follow]);
  return follow;
}
