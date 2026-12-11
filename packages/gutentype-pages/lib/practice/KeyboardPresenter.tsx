import { type LastLesson } from "@gutentype/ink/lib/practice-kit.ts";
import {
  buildKeyboardLayout,
  extractLastLessonOverlay,
  type KeyboardKeyModel,
  type KeyboardLayoutModel,
  type KeyLegendSlot,
  type LastLessonOverlayData,
  type LastLessonTransition,
  type NextKeyRole,
  resolveNextKeys,
} from "@gutentype/pages/lib/practice/keyboard-model.ts";
import { KeyboardHands } from "@gutentype/pages/lib/practice/KeyboardHands.tsx";
import * as styles from "@gutentype/pages/lib/practice/Practice.module.less";
import { keyboardProps, useKeyboard, type ZoneId } from "@keybr/keyboard";
import { type LessonKeys } from "@keybr/lesson";
import { useSettings } from "@keybr/settings";
import { withDeferred } from "@keybr/widget";
import { clsx } from "clsx";
import {
  type CSSProperties,
  memo,
  type ReactElement,
  type ReactNode,
  useId,
  useMemo,
} from "react";

const FINGER_CLASS: Readonly<Record<ZoneId, string | undefined>> = {
  pinky: styles.zonePinky,
  ring: styles.zoneRing,
  middle: styles.zoneMiddle,
  leftIndex: styles.zoneLeftIndex,
  rightIndex: styles.zoneRightIndex,
  thumb: styles.zoneThumb,
  left: undefined,
  right: undefined,
  digit: undefined,
  top: undefined,
  home: undefined,
  bottom: undefined,
};

const LEGEND_SLOT_CLASS: Readonly<Record<KeyLegendSlot, string>> = {
  bl: styles.keyLegendBl,
  tl: styles.keyLegendTl,
  br: styles.keyLegendBr,
  tr: styles.keyLegendTr,
};

type KeyCapProps = {
  readonly model: KeyboardKeyModel;
  readonly nextRole: NextKeyRole | null;
  readonly isDepressed: boolean;
  readonly isToggled: boolean;
  readonly showColors: boolean;
};

const KeyCap = memo(function KeyCap({
  model,
  nextRole,
  isDepressed,
  isToggled,
  showColors,
}: KeyCapProps): ReactNode {
  const inlineStyle = useMemo<CSSProperties>(
    () => ({
      left: `${model.xPx}px`,
      top: `${model.yPx}px`,
      inlineSize: `${model.widthPx}px`,
      blockSize: `${model.heightPx}px`,
    }),
    [model.xPx, model.yPx, model.widthPx, model.heightPx],
  );

  const fingerClass =
    showColors && model.finger != null ? FINGER_CLASS[model.finger] : undefined;
  const isNext = nextRole != null;
  const isShaped = model.shapePath != null && model.shapeViewBox != null;

  return (
    <span
      className={clsx(
        "gt-key",
        styles.keyAbs,
        model.isGrow && "gt-key--grow",
        model.isMod && "gt-key--mod",
        model.isOff && "gt-key--off",
        model.isHome && "gt-key--home",
        isNext && "gt-key--next",
        nextRole === "prefix" && styles.keyNextPrefix,
        nextRole === "modifier" && styles.keyNextMod,
        isDepressed && styles.keyDepressed,
        isToggled && styles.keyToggled,
        isShaped && styles.keyShaped,
      )}
      style={inlineStyle}
      data-key={model.id}
      data-next-role={nextRole ?? undefined}
      data-shaped={isShaped ? "" : undefined}
    >
      {isShaped && (
        <svg
          className={styles.keyShapeSvg}
          viewBox={model.shapeViewBox!}
          preserveAspectRatio="none"
          aria-hidden="true"
          focusable="false"
        >
          <path className={styles.keyShapePath} d={model.shapePath!} />
        </svg>
      )}
      {fingerClass != null && (
        <span
          className={clsx(styles.fingerStripe, fingerClass)}
          data-finger={model.finger ?? undefined}
          aria-hidden="true"
        />
      )}
      {model.legends.length > 0 ? (
        <span className={styles.keyLegends}>
          {model.legends.map((item) => (
            <span
              key={item.slot}
              className={clsx(
                styles.keyLegendItem,
                LEGEND_SLOT_CLASS[item.slot],
                item.isPrimary && styles.keyLegendPrimary,
                item.isDead && styles.keyLegendDead,
              )}
              data-legend-slot={item.slot}
              data-dead={item.isDead ? "" : undefined}
            >
              {item.text}
            </span>
          ))}
        </span>
      ) : (
        <span className={styles.keyLabel}>{model.label}</span>
      )}
    </span>
  );
});

const NEXT_ROLE_BITS: Readonly<Record<NextKeyRole, number>> = {
  primary: 1,
  prefix: 2,
  modifier: 3,
};

/**
 * Caches prebuilt `<KeyCap>` React elements per key & state bitmask (mirroring
 * Keybr's `KeyLayer`), so unchanged keys return the exact same React element
 * reference across keystrokes and React skips reconciling them entirely.
 */
export class KeyElementCache {
  private readonly cache = new Map<number, ReactElement<KeyCapProps>>();

  constructor(readonly model: KeyboardKeyModel) {}

  select(
    nextRole: NextKeyRole | null,
    isDepressed: boolean,
    isToggled: boolean,
    showColors: boolean,
  ): ReactElement<KeyCapProps> {
    const bits =
      (isDepressed ? 1 : 0) |
      (isToggled ? 2 : 0) |
      (showColors ? 4 : 0) |
      ((nextRole != null ? NEXT_ROLE_BITS[nextRole] : 0) << 3);
    let el = this.cache.get(bits);
    if (el == null) {
      el = (
        <KeyCap
          key={this.model.id}
          model={this.model}
          nextRole={nextRole}
          isDepressed={isDepressed}
          isToggled={isToggled}
          showColors={showColors}
        />
      );
      this.cache.set(bits, el);
    }
    return el;
  }
}

const KEYS_IN_A_GROUP = 13;

type KeyGroupProps = {
  readonly keys: readonly ReactElement<KeyCapProps>[];
};

/**
 * A run of keys React can pass over in one step while none of them changes. A key typed changes two or three keys out
 * of sixty, and from each of the rest React otherwise climbs the whole page to learn that nothing above it changed.
 */
const KeyGroup = memo(function KeyGroup({ keys }: KeyGroupProps): ReactNode {
  return <>{keys}</>;
}, sameKeys);

function sameKeys(prev: KeyGroupProps, next: KeyGroupProps): boolean {
  return (
    prev.keys.length === next.keys.length &&
    prev.keys.every((key, index) => key === next.keys[index])
  );
}

function transitionArcPath(t: LastLessonTransition): string {
  const dx = t.x1 - t.x0;
  const dy = t.y1 - t.y0;
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len < 1) {
    return "";
  }
  const theta = Math.atan2(dy, dx);
  const ox = dy / len;
  const oy = -dx / len;
  const mx = t.x0 + dx / 2 + (ox * len) / 4;
  const my = t.y0 + dy / 2 + (oy * len) / 4;
  const pad = 4;
  const x0 = t.x0 + Math.cos(theta) * pad;
  const y0 = t.y0 + Math.sin(theta) * pad;
  const x1 = t.x1 - Math.cos(theta) * pad;
  const y1 = t.y1 - Math.sin(theta) * pad;
  return `M ${x0.toFixed(1)} ${y0.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`;
}

const LastLessonOverlay = memo(function LastLessonOverlay({
  layout,
  data,
}: {
  readonly layout: KeyboardLayoutModel;
  readonly data: LastLessonOverlayData;
}): ReactNode {
  const uid = useId();
  const hasMarks =
    data.hits.length > 0 ||
    data.misses.length > 0 ||
    data.hitTransitions.length > 0 ||
    data.missTransitions.length > 0;
  if (!hasMarks) {
    return null;
  }
  const hatchId = `gt-miss-hatch-${uid}`;
  const hitArrowId = `gt-hit-arrow-${uid}`;
  const missEndId = `gt-miss-end-${uid}`;

  return (
    <svg
      className={styles.kbOverlay}
      viewBox={`0 0 ${layout.widthPx} ${layout.heightPx}`}
      data-kb-overlay=""
      aria-hidden="true"
      focusable="false"
    >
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
            stroke="var(--hot)"
            strokeWidth="2.2"
          />
        </pattern>
        <marker
          id={hitArrowId}
          markerWidth="5"
          markerHeight="6"
          refX="4.5"
          refY="3"
          orient="auto"
          markerUnits="strokeWidth"
        >
          <path d="M 0 0 L 0 6 L 5 3 z" fill="var(--hud)" stroke="none" />
        </marker>
        <marker
          id={missEndId}
          markerWidth="6"
          markerHeight="6"
          refX="3"
          refY="3"
          orient="auto"
          markerUnits="strokeWidth"
        >
          <path
            d="M 3 0.5 L 5.5 3 L 3 5.5 L 0.5 3 z"
            fill="var(--paper)"
            stroke="var(--hot)"
            strokeWidth="1.2"
          />
        </marker>
      </defs>
      {/* Top-left filled semicircle for hits (never hidden by misses) */}
      {data.hits.map((mark) => {
        const r = mark.weight * 10 + 6;
        return (
          <path
            key={`hit-${mark.id}`}
            className={styles.markHit}
            data-mark="hit"
            data-mark-key={mark.id}
            d={`M ${(mark.x - r).toFixed(1)} ${(mark.y + r).toFixed(1)} A ${r.toFixed(1)} ${r.toFixed(1)} 0 0 1 ${(mark.x + r).toFixed(1)} ${(mark.y - r).toFixed(1)} Z`}
          />
        );
      })}
      {/* Bottom-right hatched semicircle for misses (coexists with hits on same key) */}
      {data.misses.map((mark) => {
        const r = mark.weight * 10 + 6;
        return (
          <path
            key={`miss-${mark.id}`}
            className={styles.markMiss}
            data-mark="miss"
            data-mark-key={mark.id}
            fill={`url(#${hatchId})`}
            d={`M ${(mark.x - r).toFixed(1)} ${(mark.y + r).toFixed(1)} A ${r.toFixed(1)} ${r.toFixed(1)} 0 0 0 ${(mark.x + r).toFixed(1)} ${(mark.y - r).toFixed(1)} Z`}
          />
        );
      })}
      {/* Key-to-key hit transitions: solid arc + solid arrowhead */}
      {data.hitTransitions.map((tr) => (
        <path
          key={`ht-${tr.fromId}-${tr.toId}`}
          className={styles.arcHit}
          data-transition="hit"
          data-from={tr.fromId}
          data-to={tr.toId}
          d={transitionArcPath(tr)}
          opacity={tr.weight * 0.7 + 0.25}
          markerEnd={`url(#${hitArrowId})`}
        />
      ))}
      {/* Key-to-key miss transitions: dashed arc + open diamond endpoint */}
      {data.missTransitions.map((tr) => (
        <path
          key={`mt-${tr.fromId}-${tr.toId}`}
          className={styles.arcMiss}
          data-transition="miss"
          data-from={tr.fromId}
          data-to={tr.toId}
          d={transitionArcPath(tr)}
          opacity={tr.weight * 0.7 + 0.3}
          markerEnd={`url(#${missEndId})`}
        />
      ))}
    </svg>
  );
});

/*
 * Swapped in for Keybr's page-practice/lib/practice/KeyboardPresenter.tsx.
 * Draws the ink `.gt-kb` HTML keyboard dynamically from `useKeyboard()` using
 * full 2D coordinates, ISO shaped keys, multi-layer legends, cached key
 * elements (so keystrokes reuse unchanged React elements), separate hit/miss
 * and transition overlays, and dynamic home-row paused hands.
 */
export const KeyboardPresenter = memo(function KeyboardPresenter({
  focus,
  depressedKeys,
  toggledKeys,
  suffix,
  lastLesson,
  lessonKeys,
}: {
  readonly focus: boolean;
  readonly depressedKeys: readonly string[];
  readonly toggledKeys: readonly string[];
  readonly suffix: readonly number[];
  readonly lastLesson: LastLesson | null;
  readonly lessonKeys?: LessonKeys;
}): ReactNode {
  const { settings } = useSettings();
  const keyboard = useKeyboard();
  const showColors = settings.get(keyboardProps.colors);
  const showPointers = settings.get(keyboardProps.pointers);

  const layout = useMemo(
    () => buildKeyboardLayout(keyboard, lessonKeys),
    [keyboard, lessonKeys],
  );

  const keyGroups = useMemo(() => {
    const caches = layout.keys.map((model) => new KeyElementCache(model));
    const groups: KeyElementCache[][] = [];
    for (let i = 0; i < caches.length; i += KEYS_IN_A_GROUP) {
      groups.push(caches.slice(i, i + KEYS_IN_A_GROUP));
    }
    return groups;
  }, [layout]);

  const nextCodePoint =
    focus && showPointers && suffix.length > 0 ? suffix[0] : null;
  const nextPlan = useMemo(
    () => resolveNextKeys(keyboard, nextCodePoint),
    [keyboard, nextCodePoint],
  );

  const overlay = useMemo(
    () =>
      focus ? extractLastLessonOverlay(keyboard, layout, lastLesson) : null,
    [keyboard, layout, focus, lastLesson],
  );

  const stageStyle = useMemo<CSSProperties>(
    () => ({
      inlineSize: `${layout.widthPx}px`,
      blockSize: `${layout.heightPx}px`,
    }),
    [layout.widthPx, layout.heightPx],
  );

  return (
    <div className={clsx("gt-kb", styles.kbWrap)} dir="ltr" aria-hidden="true">
      <div className={styles.kbStage} style={stageStyle}>
        {keyGroups.map((group, index) => (
          <KeyGroup
            key={index}
            keys={group.map((cache) =>
              cache.select(
                nextPlan.roles.get(cache.model.id) ?? null,
                depressedKeys.includes(cache.model.id),
                toggledKeys.includes(cache.model.id),
                showColors,
              ),
            )}
          />
        ))}
        {overlay != null && (
          <LastLessonOverlay layout={layout} data={overlay} />
        )}
        {!focus && (
          <KeyboardHands
            widthPx={layout.widthPx}
            heightPx={layout.heightPx}
            leftHand={layout.leftHand}
            rightHand={layout.rightHand}
          />
        )}
      </div>
    </div>
  );
});
KeyboardPresenter.displayName = "GutentypeInkKeyboardPresenter";

export const DeferredKeyboardPresenter = withDeferred(KeyboardPresenter);
DeferredKeyboardPresenter.displayName = "GutentypeInkDeferredKeyboardPresenter";
