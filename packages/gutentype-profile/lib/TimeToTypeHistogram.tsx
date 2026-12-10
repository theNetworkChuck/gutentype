import { Chart, chartArea, type SizeProps } from "@keybr/chart/lib/Chart.tsx";
import { withStyles } from "@keybr/chart/lib/decoration.ts";
import { bucketize } from "@keybr/chart/lib/dist/util.ts";
import {
  type ChartStyles,
  useChartStyles,
} from "@keybr/chart/lib/use-chart-styles.ts";
import { useFormatter } from "@keybr/lesson-ui";
import { Range, Vector } from "@keybr/math";
import { timeToSpeed } from "@keybr/result";
import { Canvas, type Rect, type ShapeList, Shapes } from "@keybr/widget";
import { type ReactNode } from "react";

type StepSample = {
  readonly timeToType: number;
};

/*
 * Replaces `@keybr/chart/lib/TimeToTypeHistogram.tsx` at bundle time (keybr-replacements.json, ISC-74).
 * Reduces bottom axis ticks when the plot box is narrow (e.g., 390px phone viewport) so tick labels never overlap.
 */
export function TimeToTypeHistogram({
  steps,
  width,
  height,
}: {
  readonly steps: readonly StepSample[];
} & SizeProps): ReactNode {
  const styles = useChartStyles();
  const paint = useTimeToTypePaint(styles, steps);
  return (
    <Chart width={width} height={height}>
      <Canvas paint={chartArea(styles, paint)} />
    </Chart>
  );
}

TimeToTypeHistogram.displayName = "GutentypeTimeToTypeHistogram";

export function useTimeToTypePaint(
  styles: ChartStyles,
  steps: readonly StepSample[],
) {
  const { formatSpeed } = useFormatter();
  const g = withStyles(styles);

  const histogram = buildHistogram(steps);

  const vIndex = new Vector();
  const vValue = new Vector();
  for (let index = 0; index < histogram.length; index++) {
    vIndex.add(index);
    vValue.add(histogram[index]);
  }
  const rIndex = Range.from(vIndex);
  const rValue = Range.from(vValue);

  return (box: Rect): ShapeList => {
    const xLines = box.width < 360 ? 2 : 5;
    return [
      g.paintGrid(box, "horizontal", { lines: 5 }),
      g.paintGrid(box, "vertical", { lines: xLines }),
      g.paintAxis(box, "bottom"),
      g.paintAxis(box, "left"),
      paintHistogram(),
      box.width < 80
        ? []
        : g.paintTicks(box, rIndex, "bottom", {
            lines: xLines,
            fmt: formatSpeed,
            style: styles.valueLabel,
          }),
    ];

    function paintHistogram(): ShapeList {
      return Shapes.fill(
        styles.speed,
        [...rIndex.steps()].map((index) => {
          const w = Math.ceil(box.width / rIndex.span);
          const x = Math.round(rIndex.normalize(index, 1) * box.width);
          const y = Math.round(rValue.normalize(vValue.at(index)) * box.height);
          return Shapes.rect({
            x: box.x + x,
            y: box.y + box.height - y,
            width: w,
            height: y,
          });
        }),
      );
    }
  };
}

function buildHistogram(steps: readonly StepSample[]) {
  const histogram = new Array(1501).fill(0);
  for (const { timeToType } of steps) {
    if (timeToType > 0) {
      const index = Math.round(timeToSpeed(timeToType));
      if (index >= 0 && index < histogram.length) {
        histogram[index] += 1;
      }
    }
  }
  return bucketize(histogram, 15);
}
