/*
 * ISC-176, ISC-177: the line being typed is centered as soon as its caret is there. Keybr draws the caret only once
 * its text area has the focus and has rendered again, and a frame can come before that render.
 */
import { test } from "node:test";
import { FakeIntlProvider } from "@keybr/intl";
import { FakeSettingsContext } from "@keybr/settings";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { deepEqual, equal, isNotNull } from "rich-assert";
import { ReadChapterPage } from "./pages/ReadChapterPage.tsx";

test("ISC-176: the line is followed after its caret is drawn, even when a frame comes first", async (t) => {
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
    cleanup();
    if (original) Object.defineProperty(globalThis, "visualViewport", original);
    else Reflect.deleteProperty(globalThis, "visualViewport");
  });
  // The worst order: every frame runs at once, before React can render what the focus changed.
  t.mock.method(globalThis, "requestAnimationFrame", (run: () => void) => {
    run();
    return 0;
  });
  const caret = () =>
    document.querySelector(
      '[data-gt-active-verse] span[style*="position: absolute"]',
    );
  // Nothing has a size here, so each time the page follows the line it scrolls. Note whether the caret was drawn.
  const followed: boolean[] = [];
  t.mock.method(window, "scrollBy", () => {
    followed.push(caret() != null);
  });

  const r = render(
    <FakeIntlProvider>
      <FakeSettingsContext>
        <MemoryRouter initialEntries={["/read/john/8?verse=1"]}>
          <Routes>
            <Route path="/read/:book/:chapter" element={<ReadChapterPage />} />
          </Routes>
        </MemoryRouter>
      </FakeSettingsContext>
    </FakeIntlProvider>,
  );
  const box = await r.findByRole("textbox", { name: "Verse" });
  equal(document.activeElement, box);
  // The box has its name and the focus one render before the caret is drawn, and a busy machine can stop in between.
  // The render that draws the caret must also follow the line, so that is checked at once and not waited for.
  await waitFor(() => isNotNull(caret()));
  equal(followed.at(-1), true);

  // The focus coming back follows the line again, once, and so does a tap, which takes the focus away and returns it.
  followed.length = 0;
  act(() => box.blur());
  equal(caret(), null);
  act(() => box.focus());
  deepEqual(followed, [true]);
  act(() => {
    box.blur();
    box.focus();
  });
  deepEqual(followed, [true, true]);
});
