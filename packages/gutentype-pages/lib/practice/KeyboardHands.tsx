import { memo, type ReactNode } from "react";
import * as styles from "./Practice.module.less";

/**
 * Lightweight left-and-right hand silhouettes shown over the home row when
 * Learn is paused (`!focus`), preserving Keybr's paused-hands visual cue
 * without rendering Keybr's heavy 48 KB SVG ZonesLayer.
 */
export const KeyboardHands = memo(function KeyboardHands(): ReactNode {
  return (
    <svg
      className={styles.kbHands}
      viewBox="0 0 744 234"
      aria-hidden="true"
      focusable="false"
    >
      {/* Left hand resting over A S D F and Space */}
      <g className={styles.handPath}>
        <path d="M 110 232 L 106 162 C 105 148 116 144 123 156 L 128 168 L 138 118 C 141 104 156 105 156 120 L 154 158 L 176 106 C 180 92 196 95 194 110 L 188 156 L 214 114 C 220 100 235 106 230 120 L 218 162 L 260 170 C 276 173 280 189 264 195 L 222 204 L 212 232 Z" />
      </g>
      {/* Right hand resting over J K L ; and Space */}
      <g className={styles.handPath}>
        <path d="M 634 232 L 638 162 C 639 148 628 144 621 156 L 616 168 L 606 118 C 603 104 588 105 588 120 L 590 158 L 568 106 C 564 92 548 95 550 110 L 556 156 L 530 114 C 524 100 509 106 514 120 L 526 162 L 484 170 C 468 173 464 189 480 195 L 522 204 L 532 232 Z" />
      </g>
    </svg>
  );
});
