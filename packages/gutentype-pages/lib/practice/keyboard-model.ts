import { type LastLesson } from "@gutentype/ink/lib/practice-kit.ts";
import {
  type Keyboard,
  KeyCharacters,
  type KeyId,
  type KeyShape,
  type ZoneId,
} from "@keybr/keyboard";
import { type LessonKeys } from "@keybr/lesson";

export type KeyboardKeyModel = {
  readonly id: KeyId;
  readonly label: string;
  readonly widthPx: number | null;
  readonly marginStartPx: number | null;
  readonly isGrow: boolean;
  readonly isMod: boolean;
  readonly isHome: boolean;
  readonly isOff: boolean;
  readonly finger: ZoneId | null;
};

export type KeyboardRowModel = {
  readonly y: number;
  readonly keys: readonly KeyboardKeyModel[];
};

const KEY_UNIT_PX = 44;
const KEY_GAP_PX = 6;

const MODIFIER_IDS = new Set<string>([
  "Backspace",
  "Tab",
  "CapsLock",
  "Enter",
  "ShiftLeft",
  "ShiftRight",
  "ControlLeft",
  "ControlRight",
  "AltLeft",
  "AltRight",
  "MetaLeft",
  "MetaRight",
  "ContextMenu",
  "Space",
]);

const SHORT_LABELS: Readonly<Record<string, string>> = {
  "Backspace": "Bksp",
  "Caps Lock": "Caps",
  "Control": "Ctrl",
  "Return": "Enter",
  "Space": "",
};

function keyLabel(keyboard: Keyboard, shape: KeyShape): string {
  if (shape.id === "Space") {
    return "";
  }
  if (shape.labels.length > 0) {
    const raw = shape.labels[0].text;
    return SHORT_LABELS[raw] ?? raw;
  }
  const { a } = shape;
  if (KeyCharacters.isCodePoint(a)) {
    if (a === 0x20 || a === 0xa0 || a === 0x202f) {
      return "";
    }
    return keyboard.layout.language.letterName(a);
  }
  if (KeyCharacters.isDead(a)) {
    return String.fromCodePoint(a.dead);
  }
  if (KeyCharacters.isLigature(a)) {
    return a.ligature;
  }
  return "";
}

function isKeyLocked(shape: KeyShape, lessonKeys?: LessonKeys): boolean {
  if (lessonKeys == null) {
    return false;
  }
  const { a } = shape;
  if (!KeyCharacters.isCodePoint(a)) {
    return false;
  }
  const key = lessonKeys.find(a);
  return key != null && !key.isIncluded;
}

/**
 * Builds the row-by-row HTML keyboard layout from `@keybr/keyboard`'s `Keyboard`
 * geometry and the current lesson's locked/unlocked `LessonKeys`.
 * Call once per `(keyboard, lessonKeys)` inside `useMemo`, never per keystroke.
 */
export function buildKeyboardRows(
  keyboard: Keyboard,
  lessonKeys?: LessonKeys,
): readonly KeyboardRowModel[] {
  const byRow = new Map<number, KeyShape[]>();
  for (const shape of keyboard.shapes.values()) {
    // Only main typing rows (y 0..4); ignore numpad keys past x >= 15.5 on full layouts.
    if (shape.y < 0 || shape.y > 4 || shape.x >= 15.5) {
      continue;
    }
    const rowY = Math.round(shape.y);
    let list = byRow.get(rowY);
    if (list == null) {
      list = [];
      byRow.set(rowY, list);
    }
    list.push(shape);
  }

  const rowYs = [...byRow.keys()].sort((a, b) => a - b);
  return rowYs.map((y) => {
    const shapes = byRow.get(y)!.sort((a, b) => a.x - b.x);
    let prevRight = 0;
    const keys: KeyboardKeyModel[] = shapes.map((shape) => {
      const gapUnits = shape.x - prevRight;
      const marginStartPx =
        gapUnits > 0.15
          ? Math.round(gapUnits * (KEY_UNIT_PX + KEY_GAP_PX))
          : null;
      prevRight = shape.x + shape.w;
      const isGrow = shape.w > 1.05;
      const widthPx = isGrow
        ? Math.round(shape.w * KEY_UNIT_PX + (shape.w - 1) * KEY_GAP_PX)
        : null;
      const isMod = MODIFIER_IDS.has(shape.id) || shape.labels.length > 0;
      return {
        id: shape.id,
        label: keyLabel(keyboard, shape),
        widthPx,
        marginStartPx,
        isGrow,
        isMod,
        isHome: shape.homing,
        isOff: isKeyLocked(shape, lessonKeys),
        finger: shape.finger,
      };
    });
    return { y, keys };
  });
}

/**
 * Resolves the next key (and optional opposite-hand Shift/Alt modifier key)
 * for the given code point. Returns a 2-tuple of KeyIds so callers avoid
 * allocating a Set on every keystroke.
 */
export function resolveNextKeys(
  keyboard: Keyboard,
  codePoint: number | null,
): readonly [KeyId | null, KeyId | null] {
  if (codePoint == null) {
    return [null, null];
  }
  const combo = keyboard.getCombo(codePoint);
  if (combo == null) {
    return [null, null];
  }
  const target = combo.prefix ?? combo;
  const shape = keyboard.getShape(target.id);
  if (shape == null) {
    return [null, null];
  }
  let mod: KeyId | null = null;
  if (target.modifier.shift) {
    mod = shape.hand === "left" ? "ShiftRight" : "ShiftLeft";
  } else if (target.modifier.alt) {
    mod = shape.hand === "left" ? "AltRight" : "AltLeft";
  }
  return [shape.id, mod];
}

/**
 * Extracts after-lesson hit/miss marks per physical key id.
 * Runs only when `lastLesson` changes (lesson completion or first keystroke).
 */
export function extractLastLessonMarks(
  keyboard: Keyboard,
  lastLesson: LastLesson | null,
): ReadonlyMap<KeyId, "hit" | "miss"> {
  const marks = new Map<KeyId, "hit" | "miss">();
  if (lastLesson == null) {
    return marks;
  }
  for (const { codePoint, hitCount, missCount } of lastLesson.result
    .histogram) {
    const combo = keyboard.getCombo(codePoint);
    if (combo == null) {
      continue;
    }
    if (missCount > 0) {
      marks.set(combo.id, "miss");
    } else if (hitCount > 0 && !marks.has(combo.id)) {
      marks.set(combo.id, "hit");
    }
  }
  return marks;
}
