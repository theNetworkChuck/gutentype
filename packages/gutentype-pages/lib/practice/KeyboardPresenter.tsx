import { type LastLesson } from "@gutentype/ink/lib/practice-kit.ts";
import {
  buildKeyboardRows,
  extractLastLessonMarks,
  type KeyboardKeyModel,
  resolveNextKeys,
} from "@gutentype/pages/lib/practice/keyboard-model.ts";
import { KeyboardHands } from "@gutentype/pages/lib/practice/KeyboardHands.tsx";
import * as styles from "@gutentype/pages/lib/practice/Practice.module.less";
import { keyboardProps, useKeyboard, type ZoneId } from "@keybr/keyboard";
import { type LessonKeys } from "@keybr/lesson";
import { useSettings } from "@keybr/settings";
import { withDeferred } from "@keybr/widget";
import { clsx } from "clsx";
import { type CSSProperties, memo, type ReactNode, useMemo } from "react";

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

const KeyCap = memo(function KeyCap({
  model,
  isNext,
  isDepressed,
  isToggled,
  showColors,
  mark,
}: {
  readonly model: KeyboardKeyModel;
  readonly isNext: boolean;
  readonly isDepressed: boolean;
  readonly isToggled: boolean;
  readonly showColors: boolean;
  readonly mark: "hit" | "miss" | undefined;
}): ReactNode {
  const inlineStyle = useMemo<CSSProperties | undefined>(() => {
    if (model.widthPx == null && model.marginStartPx == null) {
      return undefined;
    }
    const style: CSSProperties = {};
    if (model.widthPx != null) {
      style.inlineSize = `${model.widthPx}px`;
      style.flex = "0 0 auto";
    }
    if (model.marginStartPx != null) {
      style.marginInlineStart = `${model.marginStartPx}px`;
    }
    return style;
  }, [model.widthPx, model.marginStartPx]);

  const fingerClass =
    showColors && model.finger != null ? FINGER_CLASS[model.finger] : undefined;

  return (
    <span
      className={clsx(
        "gt-key",
        model.isGrow && "gt-key--grow",
        model.isMod && "gt-key--mod",
        model.isOff && "gt-key--off",
        model.isHome && "gt-key--home",
        isNext && "gt-key--next",
        isDepressed && styles.keyDepressed,
        isToggled && styles.keyToggled,
        fingerClass != null && styles.keyZone,
        fingerClass,
        mark === "hit" && styles.keyHit,
        mark === "miss" && styles.keyMissed,
      )}
      style={inlineStyle}
      data-key={model.id}
    >
      {model.label}
    </span>
  );
});

/*
 * Swapped in for Keybr's page-practice/lib/practice/KeyboardPresenter.tsx.
 * Draws the ink `.gt-kb` HTML keyboard dynamically from `useKeyboard()`.
 * Layout + locked/unlocked state compute once per lesson; each key is memoized
 * so a keystroke only updates the two keys whose `--next` / depressed state changed.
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

  const rows = useMemo(
    () => buildKeyboardRows(keyboard, lessonKeys),
    [keyboard, lessonKeys],
  );

  const nextCodePoint =
    focus && showPointers && suffix.length > 0 ? suffix[0] : null;
  const [nextPrimary, nextMod] = useMemo(
    () => resolveNextKeys(keyboard, nextCodePoint),
    [keyboard, nextCodePoint],
  );

  const marks = useMemo(
    () =>
      focus
        ? extractLastLessonMarks(keyboard, lastLesson)
        : new Map<string, "hit" | "miss">(),
    [keyboard, focus, lastLesson],
  );

  return (
    <div className={clsx("gt-kb", styles.kbWrap)} aria-hidden="true">
      {rows.map((row) => (
        <div key={row.y} className="gt-kb__row">
          {row.keys.map((key) => (
            <KeyCap
              key={key.id}
              model={key}
              isNext={key.id === nextPrimary || key.id === nextMod}
              isDepressed={depressedKeys.includes(key.id)}
              isToggled={toggledKeys.includes(key.id)}
              showColors={showColors}
              mark={marks.get(key.id)}
            />
          ))}
        </div>
      ))}
      {!focus && <KeyboardHands />}
    </div>
  );
});
KeyboardPresenter.displayName = "GutentypeInkKeyboardPresenter";

export const DeferredKeyboardPresenter = withDeferred(KeyboardPresenter);
DeferredKeyboardPresenter.displayName = "GutentypeInkDeferredKeyboardPresenter";
