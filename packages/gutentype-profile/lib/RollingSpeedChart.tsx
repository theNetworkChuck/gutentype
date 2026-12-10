import { Chart, chartArea, type SizeProps } from "@keybr/chart/lib/Chart.tsx";
import { withStyles } from "@keybr/chart/lib/decoration.ts";
import { paintScatterPlot, projection } from "@keybr/chart/lib/graph.ts";
import {
  type ChartStyles,
  useChartStyles,
} from "@keybr/chart/lib/use-chart-styles.ts";
import { useFormatter } from "@keybr/lesson-ui";
import { Range, Vector } from "@keybr/math";
import {
  Canvas,
  formatDuration,
  type Rect,
  type ShapeList,
  Shapes,
} from "@keybr/widget";
import { type ReactNode } from "react";

type SpeedStats = {
  readonly speed: number;
};

type StepPoint = {
  readonly timeStamp: number;
  readonly typo: boolean;
};

function computeSpeed(length: number, time: number): number {
  return time > 0 ? (length / (time / 1000)) * 60 : 0;
}

/*
 * Replaces `@keybr/chart/lib/RollingSpeedChart.tsx` at bundle time (keybr-replacements.json, ISC-74).
 * Reduces bottom duration ticks when the plot box is narrow (e.g., 390px phone viewport) so labels never overlap.
 */
export function RollingSpeedChart({
  stats,
  steps,
  width,
  height,
}: {
  readonly stats: SpeedStats;
  readonly steps: readonly StepPoint[];
} & SizeProps): ReactNode {
  const styles = useChartStyles();
  const paint = useRollingSpeedPaint(styles, stats, steps);
  return (
    <Chart width={width} height={height}>
      <Canvas paint={chartArea(styles, paint)} />
    </Chart>
  );
}

RollingSpeedChart.displayName = "GutentypeRollingSpeedChart";

export function useRollingSpeedPaint(
  styles: ChartStyles,
  stats: SpeedStats,
  steps: readonly StepPoint[],
) {
  const { formatSpeed } = useFormatter();
  const g = withStyles(styles);

  const vTime = new Vector();
  const vSpeed = new Vector();
  const vBumps = new Vector();
  const head = steps[0];
  for (let index = 1; index < steps.length; index++) {
    const delta = Math.min(10, index);
    const prev = steps[index - delta];
    const curr = steps[index];
    const speed = computeSpeed(delta, curr.timeStamp - prev.timeStamp);
    vTime.add(curr.timeStamp - head.timeStamp);
    vSpeed.add(speed);
    if (curr.typo) {
      vBumps.add(curr.timeStamp - head.timeStamp);
    }
  }

  const rTime = Range.from(vTime);
  const rSpeed = Range.from(vSpeed);

  return (box: Rect): ShapeList => {
    const xLines = box.width < 360 ? 2 : 5;
    const proj = projection(box, rTime, rSpeed);
    return [
      g.paintGrid(box, "horizontal", { lines: 5 }),
      g.paintGrid(box, "vertical", { lines: xLines }),
      g.paintAxis(box, "bottom"),
      g.paintAxis(box, "left"),
      paintScatterPlot(proj, vTime, vSpeed, {
        style: styles.speed,
      }),
      pointAverageSpeedLine(),
      paintBumps(),
      box.width < 80
        ? []
        : g.paintTicks(box, rTime, "bottom", {
            lines: xLines,
            fmt: (value) => formatDuration(value, { showMillis: true }),
          }),
      g.paintTicks(box, rSpeed, "left", { fmt: formatSpeed }),
    ];

    function pointAverageSpeedLine(): ShapeList {
      const y = Math.round(proj.y(stats.speed));
      return [
        Shapes.fill(styles.threshold, [
          Shapes.rect({
            x: box.x - 10,
            y: y,
            width: box.width + 20,
            height: 1,
          }),
        ]),
        Shapes.fillText({
          x: box.x + box.width + 15,
          y: y,
          value: formatSpeed(stats.speed),
          style: {
            ...styles.thresholdLabel,
            textAlign: "left",
            textBaseline: "middle",
          },
        }),
      ];
    }

    function paintBumps(): ShapeList {
      const r = Math.round(
        Math.min(Math.max(proj.box.width / vTime.length, 2), 6),
      );
      return Shapes.fill(
        styles.accuracy,
        [...vBumps].map((time) => {
          const x = Math.round(proj.x(time));
          return [
            Shapes.rect({
              x: x,
              y: box.y,
              width: 1,
              height: box.height,
            }),
            Shapes.circle({
              cx: x,
              cy: box.y + box.height,
              r,
            }),
          ];
        }),
      );
    }
  };
}
