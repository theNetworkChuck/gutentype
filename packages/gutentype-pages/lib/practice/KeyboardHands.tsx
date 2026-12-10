import { type HandAnchor } from "@gutentype/pages/lib/practice/keyboard-model.ts";
import { memo, type ReactNode } from "react";
import * as styles from "./Practice.module.less";

// US ANSI homing key centers (KeyF at x=4.75, KeyJ at x=7.75, y=2) in the 744x234 canvas.
const US_LEFT_ANCHOR_X = 259.5;
const US_LEFT_ANCHOR_Y = 117;
const US_RIGHT_ANCHOR_X = 409.5;
const US_RIGHT_ANCHOR_Y = 117;

/**
 * Lightweight left-and-right hand silhouettes positioned dynamically over the
 * active keyboard layout's actual home-row homing keys when Learn is paused
 * (`!focus`), preserving Keybr's paused-hands visual cue without rendering
 * Keybr's heavy 48 KB SVG ZonesLayer.
 */
export const KeyboardHands = memo(function KeyboardHands({
  widthPx,
  heightPx,
  leftHand,
  rightHand,
}: {
  readonly widthPx: number;
  readonly heightPx: number;
  readonly leftHand: HandAnchor | null;
  readonly rightHand: HandAnchor | null;
}): ReactNode {
  if (leftHand == null && rightHand == null) {
    return null;
  }
  const leftDx = leftHand != null ? leftHand.x - US_LEFT_ANCHOR_X : 0;
  const leftDy = leftHand != null ? leftHand.y - US_LEFT_ANCHOR_Y : 0;
  const rightDx = rightHand != null ? rightHand.x - US_RIGHT_ANCHOR_X : 0;
  const rightDy = rightHand != null ? rightHand.y - US_RIGHT_ANCHOR_Y : 0;

  return (
    <svg
      className={styles.kbHands}
      viewBox={`0 0 ${widthPx} ${heightPx}`}
      data-kb-hands=""
      aria-hidden="true"
      focusable="false"
    >
      {leftHand != null && (
        <g
          className={styles.handPath}
          transform={`translate(${leftDx} ${leftDy})`}
          data-hand="left"
          data-anchor-x={leftHand.x}
          data-anchor-y={leftHand.y}
        >
          <path d="M 110 232 L 106 162 C 105 148 116 144 123 156 L 128 168 L 138 118 C 141 104 156 105 156 120 L 154 158 L 176 106 C 180 92 196 95 194 110 L 188 156 L 214 114 C 220 100 235 106 230 120 L 218 162 L 260 170 C 276 173 280 189 264 195 L 222 204 L 212 232 Z" />
        </g>
      )}
      {rightHand != null && (
        <g
          className={styles.handPath}
          transform={`translate(${rightDx} ${rightDy})`}
          data-hand="right"
          data-anchor-x={rightHand.x}
          data-anchor-y={rightHand.y}
        >
          <path d="M 634 232 L 638 162 C 639 148 628 144 621 156 L 616 168 L 606 118 C 603 104 588 105 588 120 L 590 158 L 568 106 C 564 92 548 95 550 110 L 556 156 L 530 114 C 524 100 509 106 514 120 L 526 162 L 484 170 C 468 173 464 189 480 195 L 522 204 L 532 232 Z" />
        </g>
      )}
    </svg>
  );
});
