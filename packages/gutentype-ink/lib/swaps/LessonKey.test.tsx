import { test } from "node:test";
import { FakeIntlProvider } from "@keybr/intl";
import { type Key as KeybrKey } from "@keybr/lesson-ui/lib/Key.tsx";
import { FakeSettingsContext } from "@keybr/settings";
import { render } from "@testing-library/react";
import { type ComponentProps } from "react";
import { equal, isNotNull, isNull } from "rich-assert";
import { Key } from "./LessonKey.tsx";

type LessonKey = ComponentProps<typeof KeybrKey>["lessonKey"];

function tile(confidence: number | null, isIncluded = true) {
  const lessonKey = {
    letter: { codePoint: 0x61, label: "A" },
    confidence,
    isIncluded,
    isFocused: false,
    isForced: false,
  } as LessonKey;
  const r = render(
    <FakeIntlProvider>
      <FakeSettingsContext>
        <Key lessonKey={lessonKey} />
      </FakeSettingsContext>
    </FakeIntlProvider>,
  );
  const elem = r.container.querySelector<HTMLElement>("[data-code-point]");
  isNotNull(elem);
  return {
    elem,
    bar: elem.querySelector<HTMLElement>(".gt-tile-bar"),
    lessonKey,
  };
}

test("a letter's bar is as long as how sure you are of it", () => {
  for (const confidence of [0, 0.4, 1]) {
    const { elem, bar } = tile(confidence);
    isNotNull(bar);
    equal(bar.style.getPropertyValue("--c"), String(confidence));
    equal(elem.textContent, "A");
    equal(elem.style.backgroundImage, ""); // One bar, not two.
  }
  equal(tile(1.7).bar?.style.getPropertyValue("--c"), "1");
});

test("a letter not typed yet has an empty bar", () => {
  equal(tile(null).bar?.style.getPropertyValue("--c"), "0");
});

test("a letter out of play has a bar only when its ground says how sure you are of it", () => {
  isNotNull(tile(0.5, false).bar);
  isNull(tile(null, false).bar);
});

test("the tile still knows its letter", () => {
  const { elem, lessonKey } = tile(0.5);
  equal(Key.attached(elem), lessonKey);
  isNull(Key.attached(null));
  isNull(Key.attached(document.body));
});
