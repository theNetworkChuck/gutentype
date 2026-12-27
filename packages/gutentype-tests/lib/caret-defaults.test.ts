import "@gutentype/pages";
import "@keybr/test-env-browser";
import { test } from "node:test";
import { englishModel } from "@gutentype/tools/lib/learn-model.ts";
import { FakeIntlProvider } from "@keybr/intl";
import { SettingsScreen } from "@keybr/page-practice/lib/settings/SettingsScreen.tsx";
import { PhoneticModelLoader } from "@keybr/phonetic-model-loader";
import { FakeResultContext } from "@keybr/result";
import { FakeSettingsContext, Settings } from "@keybr/settings";
import {
  CaretMovementStyle,
  CaretShapeStyle,
  TextInput,
  textInputSettings,
  toTextDisplaySettings,
  WhitespaceStyle,
} from "@keybr/textinput";
import { fireEvent, render } from "@testing-library/react";
import { createElement as h } from "react";
import { deepEqual, equal, isNotNull, isTrue } from "rich-assert";
import swaps from "../../gutentype-ink/keybr-replacements.json" with { type: "json" };

// The test loader handles styles but does not do webpack's swaps. Exercise
// the registered replacement with the characters of the module it replaces.
const root = new URL("../../../", import.meta.url);
const source = "packages/keybr-textinput-ui/lib/Cursor.tsx";
const { Cursor } = await import(new URL(swaps[source], root).href);
const { renderChars } = await import(
  new URL("chars.tsx", new URL(source, root)).href
);

const saved = new Settings({
  "textDisplay.caretShapeStyle": "line",
  "textDisplay.caretMovementStyle": "smooth",
  "textDisplay.whitespaceStyle": "bar",
});

test("practice offers the saved cursor and resets to the quiet block", async () => {
  PhoneticModelLoader.loader = async () => englishModel();
  const r = render(
    h(FakeIntlProvider, {
      children: h(FakeSettingsContext, {
        initialSettings: saved,
        children: h(FakeResultContext, { children: h(SettingsScreen) }),
      }),
    }),
  );
  try {
    const selected = (label: string) =>
      isTrue((r.getByLabelText(label) as HTMLInputElement).checked, label);
    await r.findByText("Cursor movement:");
    selected("Line cursor");
    selected("Smooth cursor");
    selected("Bar whitespace");
    fireEvent.click(r.getByText("Reset"));
    selected("Block cursor");
    selected("Jumping cursor");
    selected("No whitespace");
  } finally {
    r.unmount();
  }
});

// jsdom has no layout or animation clock. Give each character a ten-pixel
// cell and let each slide run for the duration requested by the real cursor.
for (const [profile, smooth] of [
  [new Settings(), false],
  [saved, true],
] as const) {
  test(`12 keys 60 ms apart all ${smooth ? "slide on a saved line" : "jump by default"}`, ({
    mock,
  }) => {
    const settings = toTextDisplaySettings(profile);
    const input = new TextInput("abcdefghijklm", textInputSettings);
    const view = () =>
      h(Cursor, {
        settings,
        children: h("span", null, renderChars(settings, input.chars)),
      });
    mock.timers.enable({ apis: ["setTimeout"] });
    const animate = HTMLElement.prototype.animate;
    const starts: string[] = [];
    let slidingTo: string | null = null;
    mock.method(
      HTMLElement.prototype,
      "animate",
      function (
        this: HTMLElement,
        frames: Keyframe[],
        options: KeyframeAnimationOptions,
      ) {
        const slide = animate.call(this, frames, options);
        starts.push(String(frames[0].left));
        slidingTo = String(frames.at(-1)!.left);
        const timer = setTimeout(() => {
          slidingTo = null;
          slide.onfinish?.(new Event("finish") as AnimationPlaybackEvent);
        }, Number(options.duration));
        slide.cancel = () => {
          clearTimeout(timer);
          slidingTo = null;
        };
        return slide;
      },
    );
    mock.getter(
      HTMLElement.prototype,
      "offsetLeft",
      function (this: HTMLElement) {
        if (this.style.position !== "absolute") return input.pos * 10;
        // A running slide has not reached its destination yet.
        return parseInt(this.style.left) - (slidingTo == null ? 0 : 4);
      },
    );
    const r = render(view());
    try {
      const caret = r.container.querySelector<HTMLElement>(
        'span[style*="position: absolute"]',
      );
      isNotNull(caret);
      equal(caret.textContent, smooth ? "" : "a");
      equal(caret.style.width, smooth ? "2px" : "");
      const moves: (string | null)[] = [];
      const expected: (string | null)[] = [];
      for (let i = 1; i <= 12; i++) {
        mock.timers.tick(60);
        const visible: number = caret.offsetLeft;
        input.appendChar(i * 60, input.at(input.pos).codePoint, 60);
        r.rerender(view());
        if (smooth) equal(starts[i - 1], `${visible}px`, `key ${i}`);
        equal(caret.style.left, `${i * 10 - (smooth ? 2 : 0)}px`);
        moves.push(slidingTo);
        expected.push(smooth ? caret.style.left : null);
      }
      deepEqual(moves, expected);
      // A wrong key mid-slide leaves the destination unchanged.
      mock.timers.tick(60);
      input.appendChar(780, "#".codePointAt(0)!, 60);
      r.rerender(view());
      equal(input.pos, 12);
      equal(starts.length, smooth ? 12 : 0);
      equal(slidingTo, smooth ? "118px" : null);
      mock.timers.tick(100);
      equal(slidingTo, null);
      equal(
        settings.caretShapeStyle,
        smooth ? CaretShapeStyle.Line : CaretShapeStyle.Block,
      );
      equal(
        settings.caretMovementStyle,
        smooth ? CaretMovementStyle.Smooth : CaretMovementStyle.Jumping,
      );
      equal(
        settings.whitespaceStyle,
        smooth ? WhitespaceStyle.Bar : WhitespaceStyle.Space,
      );
    } finally {
      r.unmount();
    }
  });
}
