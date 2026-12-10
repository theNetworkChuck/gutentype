import { test } from "node:test";
import { useChartStyles } from "@keybr/chart/lib/use-chart-styles.ts";
import { FakeIntlProvider } from "@keybr/intl";
import { FakeSettingsContext } from "@keybr/settings";
import { Graphics, Rect, type ShapeList } from "@keybr/widget";
import { render } from "@testing-library/react";
import { equal } from "rich-assert";
import { useRollingSpeedPaint } from "./RollingSpeedChart.tsx";
import { useTimeToTypePaint } from "./TimeToTypeHistogram.tsx";

const sampleSteps = Array.from({ length: 20 }, (_, i) => ({
  timeStamp: 1_000 + i * 250,
  timeToType: 220 + (i % 5) * 30,
  typo: i === 7,
}));

const sampleStats = { speed: 240 };

function collectFillTexts(shapes: ShapeList): string[] {
  const texts: string[] = [];
  const ctx = new Proxy(
    {
      canvas: { width: 600, height: 240 },
      fillText(text: string) {
        texts.push(String(text));
      },
      measureText(text: string) {
        return { width: text.length * 7 };
      },
    },
    {
      get(target, prop) {
        if (prop in target) {
          return (target as Record<PropertyKey, unknown>)[prop];
        }
        return () => {};
      },
      set() {
        return true;
      },
    },
  ) as unknown as CanvasRenderingContext2D;
  new Graphics(ctx).paint(shapes);
  return texts;
}

test("TimeToTypeHistogram and RollingSpeedChart emit 2 bottom ticks at 390px plot width and never throw at narrow widths", () => {
  let paintHistogram!: (box: Rect) => ShapeList;
  let paintRolling!: (box: Rect) => ShapeList;

  function Harness() {
    const styles = useChartStyles();
    paintHistogram = useTimeToTypePaint(styles, sampleSteps);
    paintRolling = useRollingSpeedPaint(styles, sampleStats, sampleSteps);
    return null;
  }

  const r = render(
    <FakeIntlProvider>
      <FakeSettingsContext>
        <Harness />
      </FakeSettingsContext>
    </FakeIntlProvider>,
  );

  try {
    // 390px phone viewport: plot box.width ≈ 180px -> 2 bottom ticks (start & end), no crash
    const phoneBox = new Rect(75, 30, 180, 180);
    equal(collectFillTexts(paintHistogram(phoneBox)).length, 2);
    const rollingPhoneBottom = collectFillTexts(paintRolling(phoneBox)).filter(
      (t) => /\d:\d{2}/.test(t),
    );
    equal(rollingPhoneBottom.length, 2);

    // Ultra-narrow plot box (box.width < 80): omits bottom ticks without throwing
    const tinyBox = new Rect(75, 30, 70, 180);
    equal(collectFillTexts(paintHistogram(tinyBox)).length, 0);
    const rollingTinyBottom = collectFillTexts(paintRolling(tinyBox)).filter(
      (t) => /\d:\d{2}/.test(t),
    );
    equal(rollingTinyBottom.length, 0);

    // Desktop width (box.width >= 360): full 5 bottom ticks
    const desktopBox = new Rect(75, 30, 450, 180);
    equal(collectFillTexts(paintHistogram(desktopBox)).length, 5);
    const rollingDesktopBottom = collectFillTexts(
      paintRolling(desktopBox),
    ).filter((t) => /\d:\d{2}/.test(t));
    equal(rollingDesktopBottom.length, 5);
  } finally {
    r.unmount();
  }
});
