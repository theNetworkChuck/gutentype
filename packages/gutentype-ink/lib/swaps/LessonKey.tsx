import { fraction } from "@gutentype/ink/lib/parts.tsx";
import { type Key as KeybrKey } from "@keybr/lesson-ui/lib/Key.tsx";
import * as styles from "@keybr/lesson-ui/lib/styles.module.less";
import { useKeyStyles } from "@keybr/lesson-ui/lib/styles.ts";
import { clsx } from "clsx";
import { type ComponentProps } from "react";

/*
 * Swapped in for Keybr's keybr-lesson-ui/lib/Key.tsx: the same letter tile, with the bar Learn's tiles have, so the
 * colour of its ground is never the only sign of how sure you are of the letter (ISC-86).
 */

type Props = ComponentProps<typeof KeybrKey>;
type LessonKey = Props["lessonKey"];

export const Key = ({
  lessonKey,
  isSelectable = false,
  isCurrent = false,
  size = "normal",
  title,
  ...props
}: Props) => {
  const { keyStyles } = useKeyStyles();
  const {
    letter: { codePoint, label },
    confidence,
    isIncluded,
    isFocused,
    isForced,
  } = lessonKey;
  // The bar below says what `keyStyles` also draws as a plain line, so only the ground is taken from it.
  const { backgroundColor } = keyStyles(true, confidence);
  return (
    <span
      {...props}
      ref={Key.attach(lessonKey)}
      className={clsx(
        styles.lessonKey,
        size === "normal" && styles.lessonKey_normal,
        size === "large" && styles.lessonKey_large,
        size === "announcement" && styles.lessonKey_announcement,
        isIncluded ? styles.lessonKey_included : styles.lessonKey_excluded,
        isIncluded && confidence == null && styles.lessonKey_uncalibrated,
        isIncluded && isFocused && styles.lessonKey_focused,
        isIncluded && isForced && styles.lessonKey_forced,
        isSelectable && styles.lessonKey_selectable,
        isCurrent && styles.lessonKey_current,
      )}
      style={{ backgroundColor }}
      title={title}
      data-code-point={codePoint}
    >
      {label}
      {isIncluded || (
        <svg viewBox="0 0 100 100" className={styles.cross}>
          <path d="M 0 100 L 100 0" />
        </svg>
      )}
      {(isIncluded || confidence != null) && (
        <i className="gt-tile-bar" style={fraction(confidence ?? 0)} />
      )}
    </span>
  );
};

Key.displayName = "GutentypeInkLessonKey";

const attached = new WeakMap<Element, LessonKey>();

Key.attach = (key: LessonKey) => {
  return (target: Element | null): void => {
    if (target != null) {
      attached.set(target, key);
    }
  };
};

Key.attached = (target: Element | null): LessonKey | null => {
  return target != null ? (attached.get(target) ?? null) : null;
};
