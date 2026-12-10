import { type KeyShape, useKeyboard } from "@keybr/keyboard";
import { clsx } from "clsx";
import { memo, type ReactNode, useId } from "react";

const margin = 15;
const keySize = 40;
const keyGap = 2;

function keyCenter(shape: KeyShape): {
  readonly x: number;
  readonly y: number;
} {
  return {
    x: shape.x * keySize + (shape.w * (keySize - keyGap)) / 2,
    y: shape.y * keySize + (shape.h * (keySize - keyGap)) / 2,
  };
}

/*
 * Swapped in for Keybr's keybr-keyboard-ui/lib/HeatmapLayer.tsx so miss spots (`modifier="m"`) carry the same
 * -45deg diagonal hatch as Marker.module.less `.histogram_m`, rather than relying on colour alone (ISC-86).
 */
export const HeatmapLayer = memo(function HeatmapLayer({
  histogram,
  modifier,
}: {
  readonly histogram: Iterable<readonly [codePoint: number, f: number]>;
  readonly modifier: "h" | "m" | "f";
}): ReactNode {
  type Item = [shape: KeyShape, f: number];
  const keyboard = useKeyboard();
  const rawId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const hatchId = `gt-hm-hatch-${rawId}`;
  const list = items();

  return (
    <svg x={margin} y={margin} overflow="visible">
      {modifier === "m" && list.length > 0 && (
        <defs>
          <pattern
            id={hatchId}
            width="5"
            height="5"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <line
              x1="0"
              y1="0"
              x2="0"
              y2="5"
              stroke="var(--Chart-hist-m__color)"
              strokeWidth="2.1"
            />
          </pattern>
        </defs>
      )}
      {list.map(draw)}
    </svg>
  );

  function items(): Item[] {
    const map = new Map<KeyShape, number>();
    for (const [codePoint, f] of histogram) {
      if (f > 0) {
        const shape = getShape(codePoint);
        if (shape != null) {
          map.set(shape, (map.get(shape) ?? 0) + f);
        }
      }
    }
    return normalize([...map]);
  }

  function normalize(entries: Item[]): Item[] {
    if (entries.length === 0) {
      return entries;
    }
    const v = entries.map((entry) => entry[1]);
    const a = Math.min(...v);
    const b = Math.max(...v);
    return entries
      .map(([shape, f]) => [shape, b > a ? (f - a) / (b - a) : 0.5] as Item)
      .sort((lhs, rhs) => lhs[1] - rhs[1]);
  }

  function getShape(codePoint: number): KeyShape | null {
    if (codePoint !== 0x0020) {
      const combo = keyboard.getCombo(codePoint);
      if (combo != null) {
        const shape = keyboard.getShape(combo.id);
        if (shape != null) {
          return shape;
        }
      }
    }
    return null;
  }

  function draw([shape, f]: Item, index: number): ReactNode {
    const { x, y } = keyCenter(shape);
    switch (modifier) {
      case "h": {
        const r = f * 15 + 5;
        return (
          <path
            key={index}
            className={clsx("gt-hm-spot")}
            fill="var(--Chart-hist-h__color)"
            opacity={0.72}
            d={`M ${x - r} ${y + r} A ${r} ${r} 0 0 1 ${x + r} ${y - r} Z`}
          />
        );
      }
      case "m": {
        const r = f * 15 + 5;
        return (
          <path
            key={index}
            className={clsx("gt-hm-spot")}
            fill={`url(#${hatchId})`}
            stroke="var(--Chart-hist-m__color)"
            strokeWidth={1.25}
            opacity={0.88}
            d={`M ${x - r} ${y + r} A ${r} ${r} 0 0 0 ${x + r} ${y - r} Z`}
          />
        );
      }
      case "f": {
        const r = f * 20 + 5;
        return (
          <circle
            key={index}
            className={clsx("gt-hm-spot")}
            cx={x}
            cy={y}
            r={r}
            fill="var(--Chart-hist-r__color)"
            opacity={0.72}
          />
        );
      }
    }
  }
});

HeatmapLayer.displayName = "GutentypeInkHeatmapLayer";

export function* flatten(
  histogram: Iterable<readonly [{ readonly codePoint: number }, number]>,
): IterableIterator<[number, number]> {
  for (const [{ codePoint }, f] of histogram) {
    yield [codePoint, f];
  }
}
