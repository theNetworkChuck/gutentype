/*
 * ISC-61 (the logic half): at 390 px with the on-screen keyboard open, the verse being typed stays above the
 * keyboard. The visual viewport is the part of the screen the keyboard leaves; keepVisible scrolls the page so the
 * typing box sits inside it. The pixel check on a real phone viewport is owed at integration.
 */
import { test, type TestContext } from "node:test";
import { renderHook } from "@testing-library/react";
import { deepEqual, equal } from "rich-assert";
import {
  centerLine,
  keepVisible,
  lastTypedChar,
  useKeepVisible,
} from "./keep-visible.ts";

function box(top: number, height: number): Element {
  return {
    getBoundingClientRect: () =>
      ({ top, bottom: top + height, height, left: 0, right: 390 }) as DOMRect,
  } as Element;
}

// An iPhone-sized layout viewport of 844 px with the keyboard open: 390 px of it still visible.
const keyboardOpen = { offsetTop: 0, height: 390 };

// Ink stores the destination in the inline top, even while the cursor is still moving from its previous line.
function cursor(origin: number, top: number, height = 30): HTMLElement {
  const text = document.createElement("div");
  text.getBoundingClientRect = box(origin, 900).getBoundingClientRect;
  const caret = document.createElement("span");
  text.append(caret);
  caret.style.top = `${top}px`;
  caret.style.lineHeight = "30px";
  caret.getBoundingClientRect = box(origin, height).getBoundingClientRect;
  return caret;
}

test("ISC-176: even a visible line goes to the middle below the sticky bar on a verse change", (t) => {
  const bar = document.createElement("header");
  bar.dataset.gt = "nav";
  bar.getBoundingClientRect = box(0, 56).getBoundingClientRect;
  document.body.append(bar);
  t.after(() => bar.remove());
  const scroll = t.mock.method(window, "scrollBy", () => {});
  centerLine(cursor(300, 0), keyboardOpen, "place");
  // 315 moves to (56 + 390) / 2 = 223.
  deepEqual(scroll.mock.calls[0].arguments, [{ top: 92, behavior: "instant" }]);
});

test("ISC-176: a wrap slides one line to the destination, including for an underline", ({
  mock,
}) => {
  const scroll = mock.method(window, "scrollBy", () => {});
  centerLine(cursor(180, 30), keyboardOpen, "wrap");
  centerLine(cursor(180, 58, 2), keyboardOpen, "wrap");
  for (const call of scroll.mock.calls) {
    deepEqual(call.arguments, [{ top: 30, behavior: "smooth" }]);
  }
  equal(scroll.mock.calls.length, 2);
});

test("ISC-176: a slide goes whole pixels, so that it is over once the line is in the middle", ({
  mock,
}) => {
  const scroll = mock.method(window, "scrollBy", () => {});
  for (const origin of [177.5, 177.75, 177.25, 122.5]) {
    centerLine(cursor(origin, 30), keyboardOpen, "wrap");
  }
  // The middle is 27.5, 27.75 and 27.25 pixels down, and 27.5 up.
  deepEqual(
    scroll.mock.calls.map(({ arguments: args }) => args[0]),
    [27, 28, 27, -27].map((top) => ({ top, behavior: "smooth" })),
  );
});

test("ISC-177: an obscured line comes into view immediately, even on a wrap in a panned viewport", ({
  mock,
}) => {
  const scroll = mock.method(window, "scrollBy", () => {});
  centerLine(cursor(100, 600), { offsetTop: 300, height: 390 }, "wrap");
  centerLine(cursor(100, 30), { offsetTop: 300, height: 390 }, "wrap");
  deepEqual(scroll.mock.calls[0].arguments, [
    { top: 220, behavior: "instant" },
  ]);
  deepEqual(scroll.mock.calls[1].arguments, [
    { top: -350, behavior: "instant" },
  ]);
});

function mountedLine(t: TestContext) {
  const viewport = Object.assign(new EventTarget(), {
    offsetTop: 0,
    height: 844,
    scale: 1,
  });
  const original = Object.getOwnPropertyDescriptor(
    globalThis,
    "visualViewport",
  );
  Object.defineProperty(globalThis, "visualViewport", {
    configurable: true,
    value: viewport,
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "visualViewport", original);
    else Reflect.deleteProperty(globalThis, "visualViewport");
  });
  const caret = cursor(10, 180); // The line runs from 190 to 220.
  const text = caret.parentElement!;
  text.className = "gt-typing-line";
  const scroll = t.mock.method(window, "scrollBy", () => {});
  const { result, unmount } = renderHook(() =>
    useKeepVisible({ current: text }, true),
  );
  t.after(unmount);
  result.current();
  scroll.mock.resetCalls();
  return { viewport, caret, scroll, key: () => result.current("key") };
}

test("ISC-176: a pan leaves a visible line alone until the next key, even on the same row", (t) => {
  const { viewport, scroll, key } = mountedLine(t);
  viewport.offsetTop = 100;
  viewport.height = 390;
  viewport.dispatchEvent(new Event("scroll"));
  equal(scroll.mock.calls.length, 0);
  key();
  deepEqual(scroll.mock.calls[0].arguments, [
    { top: -90, behavior: "instant" },
  ]);
  key();
  equal(scroll.mock.calls.length, 1);
});

test("ISC-176: a pan can hide the whole line until the next key on that row", (t) => {
  const { viewport, scroll, key } = mountedLine(t);
  viewport.offsetTop = 300;
  viewport.height = 390;
  viewport.dispatchEvent(new Event("scroll"));
  equal(scroll.mock.calls.length, 0);
  key();
  deepEqual(scroll.mock.calls[0].arguments, [
    { top: -290, behavior: "instant" },
  ]);
  key();
  equal(scroll.mock.calls.length, 1);
});

test("ISC-177: a same-scale resize brings back a line clipped by the viewport, keyboard or sticky bar", (t) => {
  const { viewport, caret, scroll } = mountedLine(t);
  const bar = document.createElement("header");
  bar.dataset.gt = "nav";
  bar.getBoundingClientRect = box(0, 56).getBoundingClientRect;
  document.body.append(bar);
  t.after(() => bar.remove());
  viewport.offsetTop = 191;
  viewport.height = 390;
  viewport.dispatchEvent(new Event("resize"));
  viewport.offsetTop = 0;
  viewport.height = 219;
  viewport.dispatchEvent(new Event("resize"));
  caret.style.top = "45px"; // The line starts at 55, one pixel under the bar.
  viewport.dispatchEvent(new Event("resize"));
  deepEqual(
    scroll.mock.calls.map(({ arguments: args }) => args[0]),
    [
      { top: -181, behavior: "instant" },
      { top: 67.5, behavior: "instant" },
      { top: -67.5, behavior: "instant" },
    ],
  );
});

test("ISC-176: pinch zoom can hide the line until the next key on that row", (t) => {
  const { viewport, scroll, key } = mountedLine(t);
  viewport.scale = 4;
  viewport.height = 211;
  viewport.dispatchEvent(new Event("resize"));
  equal(scroll.mock.calls.length, 0);
  key();
  deepEqual(scroll.mock.calls[0].arguments, [
    { top: 99.5, behavior: "instant" },
  ]);
});

test("ISC-177: pinch zoom respects a visible line, but opening and closing the keyboard recenter it", (t) => {
  const { viewport, scroll } = mountedLine(t);
  viewport.scale = 2;
  viewport.height = 422;
  viewport.dispatchEvent(new Event("resize"));
  equal(scroll.mock.calls.length, 0);
  viewport.height = 300;
  viewport.dispatchEvent(new Event("resize"));
  viewport.height = 422;
  viewport.dispatchEvent(new Event("resize"));
  deepEqual(
    scroll.mock.calls.map(({ arguments: args }) => args[0]),
    [
      { top: 55, behavior: "instant" },
      { top: -6, behavior: "instant" },
    ],
  );
});

test("a typing box hidden under the keyboard is scrolled up until its bottom clears the keyboard", () => {
  const scrolled: number[] = [];
  const dy = keepVisible(box(500, 120), keyboardOpen, (d) => scrolled.push(d));
  // Visible bottom is 390 - 12 margin = 378; the box bottom 620 moves up by 242.
  equal(dy, 242);
  equal(scrolled.length, 1);
  equal(scrolled[0], 242);
  // After the scroll the box sits at 258..378, inside the visible part.
  const after = box(500 - dy, 120).getBoundingClientRect();
  equal(after.bottom <= keyboardOpen.height - 12, true);
  equal(after.top >= 12, true);
});

test("a box already above the keyboard does not move", () => {
  const scrolled: number[] = [];
  equal(
    keepVisible(box(100, 120), keyboardOpen, (d) => scrolled.push(d)),
    0,
  );
  equal(scrolled.length, 0);
});

test("a box scrolled off the top comes back down to the visible top", () => {
  const dy = keepVisible(box(-200, 120), keyboardOpen, () => {});
  equal(dy, -212);
});

test("a box taller than the visible part shows its top, where typing starts", () => {
  const dy = keepVisible(box(300, 500), keyboardOpen, () => {});
  equal(dy, 288);
});

test("the visual viewport's own offset is honoured (iOS pans it instead of the page)", () => {
  const dy = keepVisible(
    box(700, 100),
    { offsetTop: 300, height: 390 },
    () => {},
  );
  // Visible band is 312..678; the box bottom 800 rises by 122.
  equal(dy, 122);
});

test("no viewport (an old browser) or no element: nothing happens", () => {
  equal(
    keepVisible(null, keyboardOpen, () => {}),
    0,
  );
  equal(
    keepVisible(box(500, 100), null, () => {}),
    0,
  );
});

// Review finding (2026-11-02): a verse taller than the space above the keyboard (Esther 8:9 on a phone) was
// scrolled back to its top on every keystroke, hiding the line being typed. With the caret known, the caret's
// line is what stays visible.
test("a tall verse keeps the caret's line visible, not its top", () => {
  const scrolled: number[] = [];
  // Box from 12 to 912 (900 tall); caret line at 600..630, below the 378 visible bottom.
  const dy = keepVisible(
    box(12, 900),
    keyboardOpen,
    (d) => scrolled.push(d),
    12,
    () => box(600, 30),
  );
  equal(dy, 630 - 378);
  equal(scrolled.length, 1);
});

test("a tall verse whose caret is already visible does not move", () => {
  const scrolled: number[] = [];
  // Box top is far above the screen; the caret line sits at 200..230, inside the visible part.
  const dy = keepVisible(
    box(-500, 900),
    keyboardOpen,
    (d) => scrolled.push(d),
    12,
    () => box(200, 30),
  );
  equal(dy, 0);
  equal(scrolled.length, 0);
});

test("a verse that fits the screen never looks for the caret", () => {
  let looked = 0;
  for (const top of [100, 500, -200]) {
    keepVisible(
      box(top, 120),
      keyboardOpen,
      () => {},
      12,
      () => {
        looked += 1;
        return null;
      },
    );
  }
  equal(looked, 0);
});

test("lastTypedChar finds the last character carrying Keybr's hit or miss color", () => {
  const spans = [
    { style: "color: var(--textinput--hit__color);", id: 1 },
    { style: "color: var(--textinput--miss__color);", id: 2 },
    { style: "", id: 3 },
  ].map(({ style, id }) => ({
    id,
    getAttribute: (n: string) => (n === "style" ? style : null),
  }));
  const root = { querySelectorAll: () => spans } as unknown as Element;
  equal((lastTypedChar(root) as unknown as { id: number }).id, 2);
  equal(lastTypedChar(null), null);
});
