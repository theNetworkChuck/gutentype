import { type LastLesson } from "@gutentype/ink/lib/practice-kit.ts";
import {
  type Character,
  type Keyboard,
  KeyCharacters,
  type KeyCombo,
  type KeyId,
  type KeyShape,
  Layout,
  type ZoneId,
} from "@keybr/keyboard";
import { type LessonKeys } from "@keybr/lesson";

type CodePoint = number;

function isCombiningMark(codePoint: CodePoint): boolean {
  return /\p{Mn}/u.test(String.fromCodePoint(codePoint));
}

export type KeyLegendSlot = "bl" | "tl" | "br" | "tr";

export type KeyLegendItem = {
  readonly slot: KeyLegendSlot;
  readonly text: string;
  readonly isDead: boolean;
  readonly isPrimary: boolean;
};

export type KeyboardKeyModel = {
  readonly id: KeyId;
  readonly xPx: number;
  readonly yPx: number;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly centerX: number;
  readonly centerY: number;
  readonly shapePath: string | null;
  readonly shapeViewBox: string | null;
  readonly label: string;
  readonly legends: readonly KeyLegendItem[];
  readonly isGrow: boolean;
  readonly isMod: boolean;
  readonly isHome: boolean;
  readonly isOff: boolean;
  readonly finger: ZoneId | null;
};

export type HandAnchor = {
  readonly x: number;
  readonly y: number;
};

export type KeyboardLayoutModel = {
  readonly widthPx: number;
  readonly heightPx: number;
  readonly keys: readonly KeyboardKeyModel[];
  readonly keyById: ReadonlyMap<KeyId, KeyboardKeyModel>;
  readonly leftHand: HandAnchor | null;
  readonly rightHand: HandAnchor | null;
};

export type NextKeyRole = "primary" | "prefix" | "modifier";

export type NextKeysPlan = {
  readonly primary: readonly KeyId[];
  readonly prefixes: readonly KeyId[];
  readonly modifiers: readonly KeyId[];
  readonly roles: ReadonlyMap<KeyId, NextKeyRole>;
};

export type LastLessonKeyMark = {
  readonly id: KeyId;
  readonly x: number;
  readonly y: number;
  readonly weight: number;
};

export type LastLessonTransition = {
  readonly fromId: KeyId;
  readonly toId: KeyId;
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  readonly weight: number;
};

export type LastLessonOverlayData = {
  readonly hits: readonly LastLessonKeyMark[];
  readonly misses: readonly LastLessonKeyMark[];
  readonly hitTransitions: readonly LastLessonTransition[];
  readonly missTransitions: readonly LastLessonTransition[];
};

export const KEY_UNIT_W = 44;
export const KEY_UNIT_H = 42;
export const KEY_GAP_PX = 6;
export const STEP_X = KEY_UNIT_W + KEY_GAP_PX; // 50
export const STEP_Y = KEY_UNIT_H + KEY_GAP_PX; // 48

// Keybr's internal SVG geometry scale used by `shape.shape` paths (see keybr-keyboard-ui/lib/shapes.tsx).
const KEYBR_SHAPE_UNIT = 40;
const KEYBR_SHAPE_GAP = 2;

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

const EMPTY_NEXT_PLAN: NextKeysPlan = {
  primary: [],
  prefixes: [],
  modifiers: [],
  roles: new Map(),
};

const EMPTY_OVERLAY: LastLessonOverlayData = {
  hits: [],
  misses: [],
  hitTransitions: [],
  missTransitions: [],
};

function isWhitespaceCodePoint(codePoint: CodePoint): boolean {
  return codePoint === 0x0020 || codePoint === 0x00a0 || codePoint === 0x202f;
}

function formatCharacter(
  keyboard: Keyboard,
  ch: Character | null,
): { readonly text: string; readonly isDead: boolean } | null {
  if (ch == null) {
    return null;
  }
  if (KeyCharacters.isCodePoint(ch)) {
    if (isWhitespaceCodePoint(ch)) {
      return null;
    }
    return {
      text: keyboard.layout.language.letterName(ch),
      isDead: false,
    };
  }
  if (KeyCharacters.isDead(ch)) {
    const text = isCombiningMark(ch.dead)
      ? String.fromCodePoint(0x25cc, ch.dead)
      : String.fromCodePoint(ch.dead);
    return { text, isDead: true };
  }
  if (KeyCharacters.isLigature(ch)) {
    return { text: ch.ligature, isDead: false };
  }
  return null;
}

function keySingleLabel(keyboard: Keyboard, shape: KeyShape): string {
  if (shape.id === "Space") {
    return "";
  }
  if (shape.labels.length > 0) {
    const raw = shape.labels[0].text;
    return SHORT_LABELS[raw] ?? raw;
  }
  return formatCharacter(keyboard, shape.a)?.text ?? "";
}

/**
 * Builds the secondary/dead-key legend slots for a key.
 * Standard US keys keep the mockup's plain single legend; non-US layouts (and any
 * key with AltGr / Shift+AltGr / dead-key / ligature characters) display all
 * distinct layers (`shape.a, b, c, d`), with dead keys marked for underlining.
 */
function buildKeyLegends(
  keyboard: Keyboard,
  shape: KeyShape,
): readonly KeyLegendItem[] {
  if (shape.id === "Space" || shape.labels.length > 0) {
    return [];
  }
  const { a, b, c, d } = shape;
  const hasExtendedLayer =
    c != null ||
    d != null ||
    KeyCharacters.isDead(a) ||
    KeyCharacters.isDead(b) ||
    KeyCharacters.isLigature(a) ||
    KeyCharacters.isLigature(b);

  // Keep standard US keys with the mockup's plain single centered legend.
  if (keyboard.layout.id === Layout.EN_US.id && !hasExtendedLayer) {
    return [];
  }

  const { letterName } = keyboard.layout.language;
  const ta = KeyCharacters.isCodePoint(a);
  const tb = KeyCharacters.isCodePoint(b);
  const tc = KeyCharacters.isCodePoint(c);
  const td = KeyCharacters.isCodePoint(d);
  const ab = ta && tb && letterName(a) === letterName(b);
  const cd = tc && td && letterName(c) === letterName(d);

  // Plain letter key with no AltGr/Shift+AltGr/dead characters: use the clean single centered legend.
  if (ab && c == null && d == null) {
    return [];
  }

  const legends: KeyLegendItem[] = [];
  const push = (
    slot: KeyLegendSlot,
    ch: Character | null,
    isPrimary: boolean,
  ) => {
    const formatted = formatCharacter(keyboard, ch);
    if (formatted != null) {
      legends.push({
        slot,
        text: formatted.text,
        isDead: formatted.isDead,
        isPrimary,
      });
    }
  };

  if (ab) {
    push("tl", a, true);
  } else {
    push("bl", a, false);
    push("tl", b, false);
  }

  if (cd) {
    push("br", c, true);
  } else {
    push("br", c, false);
    push("tr", d, false);
  }

  // If only one non-dead legend ended up present, let the plain centered label draw it.
  if (legends.length <= 1 && (legends.length === 0 || !legends[0].isDead)) {
    return [];
  }

  return legends;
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

function findHandAnchor(
  keyboard: Keyboard,
  keyById: ReadonlyMap<KeyId, KeyboardKeyModel>,
  side: "left" | "right",
): HandAnchor | null {
  // 1. Prefer the layout's declared homing key on that hand (mirrors Keybr's ZonesLayer).
  for (const shape of keyboard.shapes.values()) {
    if (shape.homing && shape.inZone(side)) {
      const model = keyById.get(shape.id);
      if (model != null) {
        return { x: model.centerX, y: model.centerY };
      }
    }
  }
  // 2. Fallback: home-row index key on that hand.
  const indexFinger: ZoneId = side === "left" ? "leftIndex" : "rightIndex";
  for (const shape of keyboard.shapes.values()) {
    if (shape.row === "home" && shape.finger === indexFinger) {
      const model = keyById.get(shape.id);
      if (model != null) {
        return { x: model.centerX, y: model.centerY };
      }
    }
  }
  // 3. Last resort: KeyF / KeyJ.
  const fallback = keyById.get(side === "left" ? "KeyF" : "KeyJ");
  return fallback != null ? { x: fallback.centerX, y: fallback.centerY } : null;
}

/**
 * Builds the 2D HTML keyboard layout from `@keybr/keyboard`'s `Keyboard`
 * geometry and the current lesson's locked/unlocked `LessonKeys`.
 * Call once per `(keyboard, lessonKeys)` inside `useMemo`, never per keystroke.
 */
export function buildKeyboardLayout(
  keyboard: Keyboard,
  lessonKeys?: LessonKeys,
): KeyboardLayoutModel {
  const shapes: KeyShape[] = [];
  let maxRight = 0;
  let maxBottom = 0;

  for (const shape of keyboard.shapes.values()) {
    // Only main typing rows (y 0..4); ignore numpad keys past x >= 15.5 on full layouts.
    if (shape.y < 0 || shape.y > 4 || shape.x >= 15.5) {
      continue;
    }
    shapes.push(shape);
    maxRight = Math.max(maxRight, shape.x + shape.w);
    maxBottom = Math.max(maxBottom, shape.y + shape.h);
  }

  shapes.sort((a, b) => a.y - b.y || a.x - b.x);

  const keys: KeyboardKeyModel[] = [];
  const keyById = new Map<KeyId, KeyboardKeyModel>();

  for (const shape of shapes) {
    const xPx = Math.round(shape.x * STEP_X);
    const yPx = Math.round(shape.y * STEP_Y);
    const widthPx = Math.round(shape.w * STEP_X - KEY_GAP_PX);
    const heightPx = Math.round(shape.h * STEP_Y - KEY_GAP_PX);
    const isMod = MODIFIER_IDS.has(shape.id) || shape.labels.length > 0;
    const legends = buildKeyLegends(keyboard, shape);
    const shapePath = shape.shape;
    const shapeViewBox =
      shapePath != null
        ? `0 0 ${shape.w * KEYBR_SHAPE_UNIT - KEYBR_SHAPE_GAP} ${shape.h * KEYBR_SHAPE_UNIT - KEYBR_SHAPE_GAP}`
        : null;

    const model: KeyboardKeyModel = {
      id: shape.id,
      xPx,
      yPx,
      widthPx,
      heightPx,
      centerX: xPx + widthPx / 2,
      centerY: yPx + heightPx / 2,
      shapePath,
      shapeViewBox,
      label: keySingleLabel(keyboard, shape),
      legends,
      isGrow: shape.w > 1.05,
      isMod,
      isHome: shape.homing,
      isOff: isKeyLocked(shape, lessonKeys),
      finger: shape.finger,
    };
    keys.push(model);
    keyById.set(shape.id, model);
  }

  const widthPx = Math.max(0, Math.round(maxRight * STEP_X - KEY_GAP_PX));
  const heightPx = Math.max(0, Math.round(maxBottom * STEP_Y - KEY_GAP_PX));

  return {
    widthPx,
    heightPx,
    keys,
    keyById,
    leftHand: findHandAnchor(keyboard, keyById, "left"),
    rightHand: findHandAnchor(keyboard, keyById, "right"),
  };
}

function addModifierKeys(
  keyboard: Keyboard,
  shape: KeyShape,
  combo: KeyCombo,
  modifiers: KeyId[],
  roles: Map<KeyId, NextKeyRole>,
): void {
  const pushMod = (id: KeyId) => {
    if (keyboard.getShape(id) != null && !modifiers.includes(id)) {
      modifiers.push(id);
      if (!roles.has(id)) {
        roles.set(id, "modifier");
      }
    }
  };
  if (combo.modifier.shift) {
    switch (shape.hand) {
      case "left":
        pushMod("ShiftRight");
        break;
      case "right":
        pushMod("ShiftLeft");
        break;
      default:
        pushMod("ShiftLeft");
        pushMod("ShiftRight");
        break;
    }
  }
  if (combo.modifier.alt) {
    switch (shape.hand) {
      case "left":
        pushMod("AltRight");
        break;
      case "right":
        pushMod("AltLeft");
        break;
      default:
        pushMod("AltLeft");
        pushMod("AltRight");
        break;
    }
  }
}

/**
 * Resolves the FULL key sequence for the next character: dead-key prefix(es),
 * base key, and all required Shift / AltGr / Alt modifiers across the entire
 * combo chain (matching Keybr's `PointersLayer.tsx`).
 */
export function resolveNextKeys(
  keyboard: Keyboard,
  codePoint: number | null,
): NextKeysPlan {
  if (codePoint == null) {
    return EMPTY_NEXT_PLAN;
  }
  let combo = keyboard.getCombo(codePoint);
  if (combo == null) {
    return EMPTY_NEXT_PLAN;
  }

  const primary: KeyId[] = [];
  const prefixes: KeyId[] = [];
  const modifiers: KeyId[] = [];
  const roles = new Map<KeyId, NextKeyRole>();

  let isBase = true;
  while (combo != null) {
    const shape = keyboard.getShape(combo.id);
    if (shape != null) {
      if (isBase) {
        primary.push(shape.id);
        roles.set(shape.id, "primary");
      } else {
        prefixes.unshift(shape.id);
        roles.set(shape.id, "prefix");
      }
      addModifierKeys(keyboard, shape, combo, modifiers, roles);
    }
    isBase = false;
    combo = combo.prefix;
  }

  if (roles.size === 0) {
    return EMPTY_NEXT_PLAN;
  }
  return { primary, prefixes, modifiers, roles };
}

function normalizeMarks(
  entries: ReadonlyMap<KeyId, number>,
  keyById: ReadonlyMap<KeyId, KeyboardKeyModel>,
): readonly LastLessonKeyMark[] {
  const list: [KeyId, KeyboardKeyModel, number][] = [];
  let min = Infinity;
  let max = -Infinity;
  for (const [id, raw] of entries) {
    if (raw <= 0) {
      continue;
    }
    const model = keyById.get(id);
    if (model == null) {
      continue;
    }
    list.push([id, model, raw]);
    if (raw < min) {
      min = raw;
    }
    if (raw > max) {
      max = raw;
    }
  }
  return list
    .map(([id, model, raw]) => ({
      id,
      x: model.centerX,
      y: model.centerY,
      weight: max > min ? (raw - min) / (max - min) : 0.5,
    }))
    .sort((a, b) => a.weight - b.weight);
}

function resolveKeyId(keyboard: Keyboard, codePoint: CodePoint): KeyId | null {
  if (codePoint === 0x0020) {
    return null;
  }
  const combo = keyboard.getCombo(codePoint);
  return combo != null ? combo.id : null;
}

function extractTransitions(
  keyboard: Keyboard,
  keyById: ReadonlyMap<KeyId, KeyboardKeyModel>,
  histogram: Iterable<readonly [CodePoint, CodePoint, number]>,
): readonly LastLessonTransition[] {
  const raw: [KeyboardKeyModel, KeyboardKeyModel, number][] = [];
  for (const [cp0, cp1, count] of [...histogram]
    .sort((a, b) => b[2] - a[2])
    .slice(0, 100)) {
    if (count <= 0) {
      continue;
    }
    const id0 = resolveKeyId(keyboard, cp0);
    const id1 = resolveKeyId(keyboard, cp1);
    if (id0 == null || id1 == null || id0 === id1) {
      continue;
    }
    const m0 = keyById.get(id0);
    const m1 = keyById.get(id1);
    if (m0 != null && m1 != null) {
      raw.push([m0, m1, count]);
    }
  }
  if (raw.length === 0) {
    return [];
  }
  let min = Infinity;
  let max = -Infinity;
  for (const [, , count] of raw) {
    if (count < min) {
      min = count;
    }
    if (count > max) {
      max = count;
    }
  }
  return raw
    .map(([m0, m1, count]) => ({
      fromId: m0.id,
      toId: m1.id,
      x0: m0.centerX,
      y0: m0.centerY,
      x1: m1.centerX,
      y1: m1.centerY,
      weight: max > min ? (count - min) / (max - min) : 0.5,
    }))
    .sort((a, b) => a.weight - b.weight);
}

/**
 * Extracts separate hit marks, miss marks, and key-to-key hit/miss transitions
 * for the finished-lesson keyboard overlay. Hits and misses are tracked
 * independently so mixed hits + misses on one physical key show both.
 */
export function extractLastLessonOverlay(
  keyboard: Keyboard,
  layout: KeyboardLayoutModel,
  lastLesson: LastLesson | null,
): LastLessonOverlayData {
  if (lastLesson == null) {
    return EMPTY_OVERLAY;
  }
  const hitTotals = new Map<KeyId, number>();
  for (const [{ codePoint }, count] of lastLesson.hits) {
    if (count <= 0) {
      continue;
    }
    const id = resolveKeyId(keyboard, codePoint);
    if (id != null) {
      hitTotals.set(id, (hitTotals.get(id) ?? 0) + count);
    }
  }
  const missTotals = new Map<KeyId, number>();
  for (const [{ codePoint }, count] of lastLesson.misses) {
    if (count <= 0) {
      continue;
    }
    const id = resolveKeyId(keyboard, codePoint);
    if (id != null) {
      missTotals.set(id, (missTotals.get(id) ?? 0) + count);
    }
  }

  return {
    hits: normalizeMarks(hitTotals, layout.keyById),
    misses: normalizeMarks(missTotals, layout.keyById),
    hitTransitions: extractTransitions(
      keyboard,
      layout.keyById,
      lastLesson.hits2,
    ),
    missTransitions: extractTransitions(
      keyboard,
      layout.keyById,
      lastLesson.misses2,
    ),
  };
}
