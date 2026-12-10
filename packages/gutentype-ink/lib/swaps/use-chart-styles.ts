import { type BarStyle, type Mark } from "@gutentype/ink/lib/swaps/graph.ts";
import * as styles from "@keybr/chart/lib/styles.module.less";
import { useComputedStyles } from "@keybr/themes";
import { useMemo } from "react";

export type ChartStyles = ReturnType<typeof useChartStyles>;

/*
 * Swapped in for Keybr's keybr-chart/lib/use-chart-styles.ts: the same styles, each naming the mark its points are drawn
 * with, so no line is told from another by hue alone (ISC-5).
 */
export function useChartStyles() {
  const { computeStyle, computeLineHeight } = useComputedStyles();
  return useMemo(() => {
    return {
      frame: computeStyle(styles.frame),
      headerText: computeStyle(styles.headerText),
      subheaderText: computeStyle(styles.subheaderText),
      keyLabel: computeStyle(styles.value, styles.keyFont),
      value: computeStyle(styles.value),
      valueLabel: computeStyle(styles.value, styles.valueFont),
      threshold: { ...computeStyle(styles.threshold), lineDash: [7, 6] },
      thresholdLabel: computeStyle(styles.threshold, styles.valueFont),
      complexity: marked(computeStyle(styles.complexity), "plus"),
      accuracy: marked(computeStyle(styles.accuracy), "ring"),
      speed: marked(computeStyle(styles.speed), "square"),
      histHit: bars(computeStyle(styles.hist_h), "solid"),
      histMiss: bars(computeStyle(styles.hist_m), "hatch"),
      histRatio: bars(computeStyle(styles.hist_r), "outline"),
      lineHeight: computeLineHeight(null),
    };
  }, [computeStyle, computeLineHeight]);
}
useChartStyles.displayName = "GutentypeInkChartStyles";

function marked<T extends object>(style: T, mark: Mark) {
  return { ...style, mark };
}

function bars<T extends object>(style: T, barStyle: BarStyle) {
  return { ...style, barStyle };
}
