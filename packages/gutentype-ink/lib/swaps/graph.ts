import { vBoxes } from "@keybr/chart/lib/geometry.ts";
import { type Model, type Range, type Vector } from "@keybr/math";
import {
  type Graphics,
  type GraphicsStyle,
  type Rect,
  type ShapeList,
  Shapes,
} from "@keybr/widget";

/*
 * Swapped in for Keybr's keybr-chart/lib/graph.ts. Keybr tells a chart's lines apart by hue; here each draws its points
 * with a mark of its own (use-chart-styles.ts names it): speed a square, accuracy a ring, complexity a plus.
 */
/** The mark one line's points are drawn with. */
export type Mark = "square" | "ring" | "plus";

/** The fill pattern a histogram bar is drawn with, matching Marker.module.less. */
export type BarStyle = "solid" | "hatch" | "outline";

export type MarkedStyle = GraphicsStyle & { readonly mark?: Mark };

export type HistogramStyle = GraphicsStyle & { readonly barStyle?: BarStyle };

export type Projection = {
  readonly box: Rect;
  readonly xmin: number;
  readonly xmax: number;
  readonly ymin: number;
  readonly ymax: number;
  readonly x: (v: number) => number;
  readonly y: (v: number) => number;
};

export function projection(box: Rect, xr: Range, yr: Range): Projection {
  const { x, y, width, height } = box;
  const xmin = xr.min;
  const xmax = xr.max;
  const ymin = yr.min;
  const ymax = yr.max;
  const dx = xmax - xmin;
  const dy = ymax - ymin;
  return {
    box,
    xmin,
    xmax,
    ymin,
    ymax,
    x: (v: number): number => x + ((v - xmin) / dx) * width,
    y: (v: number): number => y + (height - ((v - ymin) / dy) * height),
  };
}

export function paintScatterPlot(
  proj: Projection,
  dx: Vector,
  dy: Vector,
  {
    style,
  }: {
    readonly style: MarkedStyle;
  },
): ShapeList {
  return (g: Graphics): void => {
    const { fillStyle, mark = "square" } = style;
    g.withStyle({ ...style, strokeStyle: fillStyle, lineWidth: 1.5 }, () => {
      const r = Math.round(
        Math.min(Math.max(proj.box.width / dx.length, 2), 6),
      );
      for (let i = 0; i < dx.length; i++) {
        const x = proj.x(dx.at(i));
        const y = proj.y(dy.at(i));
        switch (mark) {
          case "square":
            g.fillRect(x - r + 1, y - r + 1, r * 2 - 2, r * 2 - 2);
            break;
          case "ring":
            g.strokeCircle(x, y, r);
            break;
          case "plus":
            g.strokeLine(x - r, y, x + r, y);
            g.strokeLine(x, y - r, x, y + r);
            break;
        }
      }
    });
  };
}
paintScatterPlot.displayName = "GutentypeInkGraph";

export function paintCurve(
  proj: Projection,
  model: Model,
  {
    style,
  }: {
    readonly style: GraphicsStyle;
  },
): ShapeList {
  return (g: Graphics): void => {
    g.withStyle(style, () => {
      const d = proj.box.width / 20;
      const s = (proj.xmax - proj.xmin) / d;
      for (let i = 0; i < d; i++) {
        const a = proj.xmin + i * s;
        const b = proj.xmin + (i + 1) * s;
        g.strokeLine(
          proj.x(a),
          proj.y(model.eval(a)),
          proj.x(b),
          proj.y(model.eval(b)),
        );
      }
    });
  };
}

export function paintHistogram(
  box: Rect,
  data: Vector,
  range: Range,
  {
    margin = 5,
    style,
  }: {
    readonly margin?: number;
    readonly style: HistogramStyle;
  },
): ShapeList {
  const { min, max } = range;
  const { barStyle = "solid" } = style;
  const bars = vBoxes(box, [...data], { margin });
  if (barStyle === "solid") {
    return Shapes.fill(
      style,
      bars.map(({ value, rect }) => {
        if (value > 0) {
          const width = rect.width;
          const height = Math.round(((value - min) / (max - min)) * box.height);
          const x = rect.x;
          const y = Math.round(box.y + box.height - height);
          return Shapes.rect({ x, y, width, height });
        } else {
          return null;
        }
      }),
    );
  }
  return (g: Graphics): void => {
    const { context } = g;
    const strokeColor = style.fillStyle ?? style.strokeStyle;
    g.withStyle({ ...style, strokeStyle: strokeColor, lineWidth: 2 }, () => {
      for (const { value, rect } of bars) {
        if (value <= 0) {
          continue;
        }
        const width = rect.width;
        const height = Math.round(((value - min) / (max - min)) * box.height);
        if (height <= 0 || width <= 0) {
          continue;
        }
        const x = rect.x;
        const y = Math.round(box.y + box.height - height);
        if (barStyle === "outline") {
          if (width <= 3 || height <= 3) {
            g.fillRect(x, y, width, height);
          } else {
            g.strokeRect(x + 1, y + 1, width - 2, height - 2);
          }
        } else {
          context.save();
          context.beginPath();
          context.rect(x, y, width, height);
          context.clip();
          context.lineWidth = 1.75;
          context.beginPath();
          const step = 8;
          for (let offset = -height; offset < width + height; offset += step) {
            context.moveTo(x + offset, y + height);
            context.lineTo(x + offset + height, y);
          }
          context.stroke();
          context.lineWidth = 1;
          context.strokeRect(
            x + 0.5,
            y + 0.5,
            Math.max(width - 1, 1),
            Math.max(height - 1, 1),
          );
          context.restore();
        }
      }
    });
  };
}
