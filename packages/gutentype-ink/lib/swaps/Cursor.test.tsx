import { test } from "node:test";
import {
  Attr,
  CaretShapeStyle,
  type Char,
  textDisplaySettings,
} from "@keybr/textinput";
import { renderChars } from "@keybr/textinput-ui/lib/chars.tsx";
import { render } from "@testing-library/react";
import { deepEqual, equal, isNotNull, isTrue } from "rich-assert";
import { Cursor } from "./Cursor.tsx";

const settings = {
  ...textDisplaySettings,
  caretShapeStyle: CaretShapeStyle.Block,
};

/** The word "ab" with the caret on one of its letters. */
function word(here: number, look = settings) {
  const chars = [0x61, 0x62].map((codePoint, i): Char => ({
    codePoint,
    attrs: i < here ? Attr.Hit : i === here ? Attr.Cursor : Attr.Normal,
  }));
  return (
    <Cursor settings={look}>
      <span>{renderChars(look, chars)}</span>
    </Cursor>
  );
}

/*
 * ISC-89: a browser that is asked where something is, after the page was written to, lays the page out there and then.
 * The caret is moved on every key, so it writes its letter, asks all it has to ask, and only then moves.
 */
test("the caret writes nothing between two measurements", ({ mock }) => {
  const r = render(word(0));
  const caret = r.container.querySelector<HTMLElement>(
    'span[style*="position: absolute"]',
  );
  isNotNull(caret);
  equal(caret.textContent, "a");

  const writes = new MutationObserver(() => {});
  writes.observe(caret, {
    attributes: true,
    characterData: true,
    childList: true,
    subtree: true,
  });
  let asked = 0;
  const late: string[] = [];
  for (const name of [
    "offsetLeft",
    "offsetTop",
    "offsetWidth",
    "offsetHeight",
  ] as const) {
    mock.getter(HTMLElement.prototype, name, () => {
      const written = writes.takeRecords().length > 0;
      if (written && asked > 0) {
        late.push(name);
      }
      asked += 1;
      return 0;
    });
  }

  r.rerender(word(1));

  equal(caret.textContent, "b");
  isTrue(asked > 0);
  deepEqual(late, []);

  writes.disconnect();
  r.unmount();
});

/*
 * ISC-89: the text's box is held to the text's own height, so that a typed letter is laid out in it and nowhere else;
 * a text that gets another height is let go before anybody can measure the page.
 */
test("the text is held in a box of its own height", ({ mock }) => {
  let resized: ResizeObserverCallback = () => {};
  let watched = 0;
  mock.property(
    globalThis,
    "ResizeObserver",
    class {
      constructor(callback: ResizeObserverCallback) {
        resized = callback;
      }
      observe() {
        watched += 1;
      }
      unobserve() {}
      disconnect() {
        watched -= 1;
      }
    },
  );
  let height = 92;
  mock.getter(HTMLElement.prototype, "offsetHeight", () => height);
  const resizeTo = (blockSize: number) => {
    const borderBoxSize = [{ blockSize, inlineSize: 500 }];
    resized([{ borderBoxSize } as any], {} as any);
  };

  const r = render(word(0));
  const { style } = r.container.firstElementChild as HTMLElement;
  equal(watched, 1);
  equal(style.contain, "");

  resizeTo(91.8);
  equal(style.contain, "layout size");
  equal(style.blockSize, "91.8px");

  r.rerender(word(1));
  equal(style.contain, "layout size");

  height = 138;
  r.rerender(word(0));
  equal(style.contain, "");
  equal(style.blockSize, "");

  resizeTo(137.7);
  equal(style.contain, "layout size");
  equal(style.blockSize, "137.7px");

  r.unmount();
  equal(watched, 0);
});

test("a text the page takes its width from is not held", ({ mock }) => {
  let resized: ResizeObserverCallback = () => {};
  mock.property(
    globalThis,
    "ResizeObserver",
    class {
      constructor(callback: ResizeObserverCallback) {
        resized = callback;
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );

  const r = render(word(0));
  const { style } = r.container.firstElementChild as HTMLElement;
  mock.getter(HTMLElement.prototype, "offsetWidth", () =>
    style.contain === "" ? 891 : 215,
  );

  const borderBoxSize = [{ blockSize: 237, inlineSize: 891 }];
  resized([{ borderBoxSize } as any], {} as any);

  equal(style.contain, "");
  equal(style.blockSize, "");

  r.unmount();
});

test("the caret goes with its letter when the window changes the text", ({
  mock,
}) => {
  let resized: ResizeObserverCallback = () => {};
  mock.property(
    globalThis,
    "ResizeObserver",
    class {
      constructor(callback: ResizeObserverCallback) {
        resized = callback;
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  let top = 0;
  mock.getter(HTMLElement.prototype, "offsetTop", () => top);

  const r = render(word(0));
  const caret = r.container.querySelector<HTMLElement>(
    'span[style*="position: absolute"]',
  );
  isNotNull(caret);
  equal(caret.style.top, "0px");

  // A narrower window breaks the line, and the letter is in its second row.
  top = 46;
  const borderBoxSize = [{ blockSize: 92, inlineSize: 500 }];
  resized([{ borderBoxSize } as any], {} as any);

  equal(caret.style.top, "46px");

  r.unmount();
});

test("the caret finds its letter in a word of several rows", ({ mock }) => {
  // Two rows of 46 pixels, "a" in the first and "b" in the second; a letter's own box is 5 pixels down in its row.
  mock.getter(HTMLElement.prototype, "offsetTop", function (this: HTMLElement) {
    return this.textContent === "ab"
      ? 100
      : this.textContent === "a"
        ? 105
        : 151;
  });
  mock.getter(HTMLElement.prototype, "offsetHeight", () => 92);
  mock.method(window, "getComputedStyle", () => ({ lineHeight: "46.44px" }));

  const line = { ...settings, caretShapeStyle: CaretShapeStyle.Line };
  const r = render(word(0, line));
  const caret = r.container.querySelector<HTMLElement>(
    'span[style*="position: absolute"]',
  );
  isNotNull(caret);
  equal(caret.style.top, "100px");
  equal(caret.style.height, "46px");

  r.rerender(word(1, line));
  equal(caret.style.top, "146px");
  equal(caret.style.height, "46px");

  r.unmount();
});
