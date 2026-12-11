/*
 * Unit tests for Piece A (Learn): dynamic 2D HTML keyboard model & presenter
 * (US + international layouts, ISO Enter, dead-key/AltGr chains, dynamic hands,
 * separate hit/miss/transition overlays, finger stripe patterns, RTL, element reuse),
 * ink indicators (readouts + delta text, daily goal floor, letter row + stable hover),
 * and swapped Presenter (Caps Lock, Bare offer, truthful meta, 7 tour IDs, manual tour).
 */
import { afterEach, beforeEach, test } from "node:test";
import {
  LessonState,
  makeLastLesson,
  ModifierState,
  names,
  Progress,
} from "@gutentype/ink/lib/practice-kit.ts";
import {
  Geometry,
  keyboardProps,
  KeyboardProvider,
  Layout,
  loadKeyboard,
} from "@keybr/keyboard";
import {
  CustomTextLesson,
  LessonKey,
  LessonKeys,
  lessonProps,
  LessonType,
} from "@keybr/lesson";
import { FakeResultContext, ResultFaker } from "@keybr/result";
import { Settings } from "@keybr/settings";
import { act, fireEvent, render } from "@testing-library/react";
import {
  deepEqual,
  equal,
  isFalse,
  isNotNull,
  isNull,
  isTrue,
} from "rich-assert";
import { TestProviders } from "../providers.test-helper.tsx";
import { Indicators, LettersIndicators, TopIndicators } from "./Indicators.tsx";
import {
  buildKeyboardLayout,
  extractLastLessonOverlay,
  KEY_UNIT_H,
  resolveNextKeys,
} from "./keyboard-model.ts";
import {
  DeferredKeyboardPresenter,
  KeyboardPresenter,
  KeyElementCache,
} from "./KeyboardPresenter.tsx";
import { Presenter } from "./Presenter.tsx";

const faker = new ResultFaker();

function makeFakeModel(
  language: ReturnType<typeof loadKeyboard>["layout"]["language"],
) {
  const letters = [..."etaoinshrdlcumwfgypbvkjxqz"].map((ch, i) => ({
    codePoint: ch.codePointAt(0)!,
    value: ch,
    label: ch.toUpperCase(),
    f: (26 - i) / 26,
    toString: () => ch,
  }));
  return {
    language,
    letters,
    nextWord: () => "the",
  } as any;
}

function makeLessonState(
  settings = new Settings().set(lessonProps.dailyGoal, 30),
  resultCount = 12,
): LessonState {
  const keyboard = loadKeyboard(Layout.EN_US);
  const withText = settings.set(
    lessonProps.customText.content,
    "the light shines",
  );
  const lesson = new CustomTextLesson(
    withText,
    keyboard,
    makeFakeModel(keyboard.layout.language),
  );
  const progress = new Progress(withText, lesson);
  if (resultCount > 0) {
    for (const r of faker.nextResultList(resultCount)) {
      progress.append(r);
    }
  }
  return new LessonState(progress, () => {});
}

beforeEach(() => {
  if (document.getElementById("root") == null) {
    const root = document.createElement("div");
    root.id = "root";
    document.body.appendChild(root);
  }
});

afterEach(() => {
  localStorage.clear();
  // Reset ModifierState.capsLock via a synthetic keyup with modifierCapsLock: false.
  window.dispatchEvent(
    new KeyboardEvent("keyup", {
      key: "CapsLock",
      code: "CapsLock",
      modifierCapsLock: false,
      bubbles: true,
    }),
  );
  document.getElementById("root")?.remove();
});

test("swap markers are present on all three swapped modules", () => {
  equal(Presenter.displayName, "GutentypeInkPresenter");
  equal(Indicators.displayName, "GutentypeInkIndicators");
  equal(KeyboardPresenter.displayName, "GutentypeInkKeyboardPresenter");
  equal(
    DeferredKeyboardPresenter.displayName,
    "GutentypeInkDeferredKeyboardPresenter",
  );
});

test("US keyboard model builds 2D layout with plain single legends, locked/home keys, and next + modifier keys", () => {
  const keyboard = loadKeyboard(Layout.EN_US);
  const state = makeLessonState(new Settings(), 0);
  // Exclude 'z' (codePoint 0x7a) and include 'e' (codePoint 0x65).
  const lessonKeys = new LessonKeys(
    [...state.lessonKeys].map((k) =>
      k.letter.codePoint === 0x7a
        ? new LessonKey({ ...k, isIncluded: false })
        : new LessonKey({ ...k, isIncluded: true }),
    ),
  );
  const layout = buildKeyboardLayout(keyboard, lessonKeys);
  equal(layout.widthPx, 744);
  equal(layout.heightPx, 234);

  const keyF = layout.keyById.get("KeyF");
  const keyJ = layout.keyById.get("KeyJ");
  const keyZ = layout.keyById.get("KeyZ");
  const keyE = layout.keyById.get("KeyE");
  const digit1 = layout.keyById.get("Digit1");
  const space = layout.keyById.get("Space");

  isNotNull(keyF ?? null);
  isTrue(keyF!.isHome);
  isTrue(keyJ!.isHome);
  isTrue(keyZ!.isOff);
  isFalse(keyE!.isOff);
  isTrue(space!.isGrow);
  isTrue(space!.isMod);
  // Standard US keys keep the mockup's plain single legend (no multi-corner split).
  equal(digit1!.legends.length, 0);
  equal(digit1!.label, "1");

  // Lowercase 'e': primary KeyE, no modifier.
  const ePlan = resolveNextKeys(keyboard, "e".codePointAt(0)!);
  equal(ePlan.roles.get("KeyE"), "primary");
  equal(ePlan.modifiers.length, 0);

  // Uppercase 'E' (left hand): primary KeyE + opposite-hand ShiftRight.
  const upperEPlan = resolveNextKeys(keyboard, "E".codePointAt(0)!);
  equal(upperEPlan.roles.get("KeyE"), "primary");
  equal(upperEPlan.roles.get("ShiftRight"), "modifier");

  // Null codePoint yields empty plan.
  const emptyPlan = resolveNextKeys(keyboard, null);
  equal(emptyPlan.roles.size, 0);
});

test("German QWERTZ lights full dead-key sequence for é, preserves ISO Enter shape, and shows secondary/dead legends", () => {
  const keyboard = loadKeyboard(Layout.DE_DE);
  const layout = buildKeyboardLayout(keyboard);

  // ISO Enter keeps its stepped 2-row height and SVG path.
  const enter = layout.keyById.get("Enter");
  isNotNull(enter ?? null);
  isTrue(enter!.heightPx > KEY_UNIT_H);
  isNotNull(enter!.shapePath);
  isNotNull(enter!.shapeViewBox);

  // Dead accent key (Equal) has underlined dead-key legends; KeyQ shows AltGr '@'.
  const acuteKey = layout.keyById.get("Equal");
  isNotNull(acuteKey ?? null);
  isTrue(acuteKey!.legends.some((l) => l.isDead));

  const keyQ = layout.keyById.get("KeyQ");
  isNotNull(keyQ ?? null);
  isTrue(keyQ!.legends.some((l) => l.slot === "br" && l.text === "@"));

  // Dead-key 'é' lights BOTH the dead acute prefix key AND base KeyE.
  const eAcutePlan = resolveNextKeys(keyboard, "é".codePointAt(0)!);
  equal(eAcutePlan.roles.get("Equal"), "prefix");
  equal(eAcutePlan.roles.get("KeyE"), "primary");

  // Render on DE_DE (ISO 102) and verify DOM highlights both keys and draws ISO Enter SVG path.
  const settings = new Settings()
    .set(keyboardProps.layout, Layout.DE_DE)
    .set(keyboardProps.geometry, Geometry.ISO_102)
    .set(keyboardProps.pointers, true);
  const r = render(
    <TestProviders settings={settings}>
      <KeyboardProvider>
        <KeyboardPresenter
          focus={true}
          depressedKeys={[]}
          toggledKeys={[]}
          suffix={["é".codePointAt(0)!]}
          lastLesson={null}
        />
      </KeyboardProvider>
    </TestProviders>,
  );

  const litKeys = [...r.container.querySelectorAll(".gt-key--next")].map((el) =>
    el.getAttribute("data-key"),
  );
  isTrue(litKeys.includes("Equal"));
  isTrue(litKeys.includes("KeyE"));
  const enterEl = r.container.querySelector('[data-key="Enter"]');
  isNotNull(enterEl);
  isNotNull(enterEl!.querySelector("svg path"));
  r.unmount();
});

test("French layouts light AltGr/dead-key chains, preserve ISO Enter, and position hands dynamically on split layouts", () => {
  // French Ergo-L: 'é' requires Alt modifier in addition to its character key.
  const ergol = loadKeyboard(Layout.FR_ERGO_L);
  const ergolPlan = resolveNextKeys(ergol, "é".codePointAt(0)!);
  isTrue(ergolPlan.primary.length === 1);
  isTrue(
    ergolPlan.modifiers.includes("AltLeft") ||
      ergolPlan.modifiers.includes("AltRight"),
  );

  // French AZERTY: ISO Enter has 2-row shape, Digit2 shows multi-layer legends, 'ê' lights dead ^ + E.
  const fr = loadKeyboard(Layout.FR_FR);
  const frLayout = buildKeyboardLayout(fr);
  const frEnter = frLayout.keyById.get("Enter");
  isNotNull(frEnter ?? null);
  isTrue(frEnter!.heightPx > KEY_UNIT_H);
  isNotNull(frEnter!.shapePath);

  const digit2 = frLayout.keyById.get("Digit2");
  isNotNull(digit2 ?? null);
  isTrue(digit2!.legends.length >= 2);

  const eCircPlan = resolveNextKeys(fr, "ê".codePointAt(0)!);
  equal(eCircPlan.roles.get("BracketLeft"), "prefix");
  equal(eCircPlan.roles.get("KeyE"), "primary");

  // Dynamic resting hand anchors: Matrix geometry shifts right-hand homing key vs US ANSI.
  const usLayout = buildKeyboardLayout(loadKeyboard(Layout.EN_US));
  const matrixLayout = buildKeyboardLayout(
    loadKeyboard(Layout.EN_US, Geometry.MATRIX),
  );
  isNotNull(usLayout.rightHand);
  isNotNull(matrixLayout.rightHand);
  isTrue(matrixLayout.rightHand!.x !== usLayout.rightHand!.x);

  const settings = new Settings().set(keyboardProps.geometry, Geometry.MATRIX);
  const r = render(
    <TestProviders settings={settings}>
      <KeyboardProvider>
        <KeyboardPresenter
          focus={false}
          depressedKeys={[]}
          toggledKeys={[]}
          suffix={[]}
          lastLesson={null}
        />
      </KeyboardProvider>
    </TestProviders>,
  );
  const rightHandG = r.container.querySelector('[data-hand="right"]');
  isNotNull(rightHandG);
  equal(
    Number(rightHandG!.getAttribute("data-anchor-x")),
    matrixLayout.rightHand!.x,
  );
  r.unmount();
});

test("KeyboardPresenter renders separate hit/miss marks, transitions, finger patterns, RTL dir=ltr, and reuses unchanged keys", () => {
  const settings = new Settings()
    .set(keyboardProps.pointers, true)
    .set(keyboardProps.colors, true);
  const state = makeLessonState(settings, 1);
  const keyboard = loadKeyboard(Layout.EN_US);

  // Build a lastLesson where 't' has BOTH hits AND misses, plus both hit2 and miss2 transitions.
  const lastLesson = makeLastLesson(faker.nextResult(), [
    { codePoint: 0x74, timeStamp: 1000, hitCount: 3, missCount: 2 } as any,
    { codePoint: 0x65, timeStamp: 1200, hitCount: 2, missCount: 0 } as any,
  ]);
  lastLesson.hits.set({ codePoint: 0x74 }, 3);
  lastLesson.misses.set({ codePoint: 0x74 }, 2);
  lastLesson.misses2.add(0x74, 0x65, 1);

  const r = render(
    <div dir="rtl">
      <TestProviders settings={settings}>
        <KeyboardProvider>
          <KeyboardPresenter
            focus={false}
            depressedKeys={[]}
            toggledKeys={[]}
            suffix={["t".codePointAt(0)!]}
            lastLesson={null}
            lessonKeys={state.lessonKeys}
          />
        </KeyboardProvider>
      </TestProviders>
    </div>,
  );

  // RTL host: .gt-kb forces dir="ltr" and physical keys increase left-to-right.
  const kbRoot = r.container.querySelector(".gt-kb");
  isNotNull(kbRoot);
  equal(kbRoot!.getAttribute("dir"), "ltr");
  const leftOf = (id: string) =>
    parseFloat(
      (r.container.querySelector(`[data-key="${id}"]`) as HTMLElement).style
        .left,
    );
  isTrue(leftOf("KeyQ") < leftOf("KeyW"));
  isTrue(leftOf("KeyW") < leftOf("KeyE"));
  isTrue(leftOf("KeyE") < leftOf("KeyP"));

  // Paused: hands SVG is shown, no key has --next.
  isNotNull(r.container.querySelector("[data-kb-hands]"));
  isNull(r.container.querySelector(".gt-key--next"));

  // Finger colour help renders distinct inner finger stripes for all 6 finger zones.
  for (const finger of [
    "pinky",
    "ring",
    "middle",
    "leftIndex",
    "rightIndex",
    "thumb",
  ]) {
    isNotNull(r.container.querySelector(`[data-finger="${finger}"]`));
  }

  // Focused with finished lesson: hands disappear, KeyT gets --next, mixed hit+miss marks & both transitions render.
  r.rerender(
    <div dir="rtl">
      <TestProviders settings={settings}>
        <KeyboardProvider>
          <KeyboardPresenter
            focus={true}
            depressedKeys={["KeyA"]}
            toggledKeys={["CapsLock"]}
            suffix={["t".codePointAt(0)!]}
            lastLesson={lastLesson}
            lessonKeys={state.lessonKeys}
          />
        </KeyboardProvider>
      </TestProviders>
    </div>,
  );

  isNull(r.container.querySelector("[data-kb-hands]"));
  const nextKey = r.container.querySelector(".gt-key--next");
  isNotNull(nextKey);
  equal(nextKey!.getAttribute("data-key"), "KeyT");

  // Mixed hits + misses on KeyT show BOTH separate marks!
  isNotNull(
    r.container.querySelector('[data-mark="hit"][data-mark-key="KeyT"]'),
  );
  isNotNull(
    r.container.querySelector('[data-mark="miss"][data-mark-key="KeyT"]'),
  );
  // Both hit and miss key-to-key transition arcs render!
  isNotNull(
    r.container.querySelector(
      '[data-transition="hit"][data-from="KeyT"][data-to="KeyE"]',
    ),
  );
  isNotNull(
    r.container.querySelector(
      '[data-transition="miss"][data-from="KeyT"][data-to="KeyE"]',
    ),
  );

  const layout = buildKeyboardLayout(keyboard, state.lessonKeys);
  const overlay = extractLastLessonOverlay(keyboard, layout, lastLesson);
  isTrue(overlay.hits.some((m) => m.id === "KeyT"));
  isTrue(overlay.misses.some((m) => m.id === "KeyT"));
  isTrue(overlay.hitTransitions.length > 0);
  isTrue(overlay.missTransitions.length > 0);

  r.unmount();
});

test("TopIndicators shows delta comparison text, floors daily goal before 100%, and hides goal when 0", () => {
  const withGoal = makeLessonState(
    new Settings().set(lessonProps.dailyGoal, 30),
    5,
  );
  const summaryWithDelta = {
    ...withGoal.summaryStats,
    speed: { ...withGoal.summaryStats.speed, delta: 2.5 },
    accuracy: { ...withGoal.summaryStats.accuracy, delta: 0.02 },
    score: { ...withGoal.summaryStats.score, delta: 15 },
  };
  const r = render(
    <TestProviders settings={withGoal.settings}>
      <TopIndicators
        summaryStats={summaryWithDelta}
        dailyGoal={{ goal: 30, value: 29.6 / 30 }}
      />
    </TestProviders>,
  );

  isNotNull(r.container.querySelector(`#${names.speed}`));
  isNotNull(r.container.querySelector(`#${names.accuracy}`));
  isNotNull(r.container.querySelector(`#${names.score}`));
  isNotNull(r.container.querySelector(`#${names.dailyGoal}`));
  isTrue(r.container.textContent!.includes("Words a minute"));
  // 29.6 of 30 minutes MUST NOT round up to "30 of 30 minutes" before 100% is reached.
  isTrue(r.container.textContent!.includes("29 of 30 minutes"));
  isFalse(r.container.textContent!.includes("30 of 30 minutes"));
  // Deltas explain what they compare against.
  isTrue(
    r.container.textContent!.includes("compared to previous average") ||
      r.container.querySelector(
        '[title="Change compared to previous average"]',
      ) != null,
  );

  // At 100% (value === 1), it reads "30 of 30 minutes".
  r.rerender(
    <TestProviders settings={withGoal.settings}>
      <TopIndicators
        summaryStats={withGoal.summaryStats}
        dailyGoal={{ goal: 30, value: 1 }}
      />
    </TestProviders>,
  );
  isTrue(r.container.textContent!.includes("30 of 30 minutes"));

  const noGoal = makeLessonState(
    new Settings().set(lessonProps.dailyGoal, 0),
    0,
  );
  r.rerender(
    <TestProviders settings={noGoal.settings}>
      <TopIndicators
        summaryStats={noGoal.summaryStats}
        dailyGoal={noGoal.dailyGoal}
      />
    </TestProviders>,
  );

  isNull(r.container.querySelector(`#${names.dailyGoal}`));
  r.unmount();
});

test("LettersIndicators keeps hover popup open when moving between a tile and its inner confidence bar", async () => {
  const state = makeLessonState(new Settings(), 5);
  const r = render(
    <TestProviders settings={state.settings}>
      <LettersIndicators
        lessonKeys={state.lessonKeys}
        streakList={state.streakList}
        keyStatsMap={state.keyStatsMap}
        settings={state.settings}
      />
    </TestProviders>,
  );

  isNotNull(r.container.querySelector(`#${names.keySet}`));
  isNotNull(r.container.querySelector(`#${names.currentKey}`));
  isNotNull(r.container.querySelector(`#${names.streakList}`));

  const tile = r.container.querySelector(".gt-lk:not(.gt-lk--locked)")!;
  const bar = tile.querySelector("i")!;
  isNotNull(tile);
  isNotNull(bar);

  // Enter tile and wait >300ms for popup to become visible in #root portal.
  const rootEl = document.getElementById("root")!;
  fireEvent.mouseOver(tile, { relatedTarget: document.body });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 350));
  });
  isTrue(rootEl.children.length > 0);
  const popupNode = rootEl.firstElementChild;
  isNotNull(popupNode);

  // Move pointer from tile onto its nested <i> bar: mouseout with relatedTarget=bar must NOT close or restart popup.
  fireEvent.mouseOut(tile, { relatedTarget: bar });
  fireEvent.mouseOver(bar, { relatedTarget: tile });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 350));
  });
  // Popup stays mounted and is the exact same node (never closed/reopened).
  equal(rootEl.firstElementChild, popupNode);

  r.unmount();
});

test("Presenter renders truthful lesson meta, updates Caps Lock immediately, keeps NextVerseOffer in Bare, and opens manual tour on click", async () => {
  // Custom Text lesson reports "custom text", never "real words from the BSB".
  const customState = makeLessonState(
    new Settings()
      .set(lessonProps.dailyGoal, 30)
      .set(lessonProps.type, LessonType.CUSTOM),
    5,
  );
  const r = render(
    <TestProviders settings={customState.settings}>
      <FakeResultContext initialResults={[]}>
        <KeyboardProvider>
          <Presenter
            state={customState}
            lines={customState.lines}
            depressedKeys={[]}
            onResetLesson={() => {}}
            onSkipLesson={() => {}}
            onKeyDown={() => {}}
            onKeyUp={() => {}}
            onInput={() => {}}
          />
        </KeyboardProvider>
      </FakeResultContext>
    </TestProviders>,
  );

  isTrue(r.container.textContent!.includes("Lesson 6"));
  isTrue(r.container.textContent!.includes("custom text"));
  isFalse(r.container.textContent!.includes("real words from the BSB"));

  // Switch to Guided lesson: reports "real words from the BSB".
  const guidedState = makeLessonState(
    new Settings()
      .set(lessonProps.dailyGoal, 30)
      .set(lessonProps.type, LessonType.GUIDED),
    5,
  );
  r.rerender(
    <TestProviders settings={guidedState.settings}>
      <FakeResultContext initialResults={[]}>
        <KeyboardProvider>
          <Presenter
            state={guidedState}
            lines={guidedState.lines}
            depressedKeys={[]}
            onResetLesson={() => {}}
            onSkipLesson={() => {}}
            onKeyDown={() => {}}
            onKeyUp={() => {}}
            onInput={() => {}}
          />
        </KeyboardProvider>
      </FakeResultContext>
    </TestProviders>,
  );
  isTrue(r.container.textContent!.includes("real words from the BSB"));

  // All seven help-tour IDs MUST be present in Normal view.
  for (const id of [
    names.textInput,
    names.keyboard,
    names.speed,
    names.accuracy,
    names.score,
    names.keySet,
    names.currentKey,
  ]) {
    isNotNull(r.container.querySelector(`#${id}`));
  }

  // Caps Lock toggled while focused shows and clears "Caps Lock is on" immediately without character input.
  const input = r.container.querySelector("input, textarea") as HTMLElement;
  isNotNull(input);
  await act(async () => {
    fireEvent.focus(input);
  });
  isFalse(r.container.textContent!.includes("Caps Lock is on"));

  await act(async () => {
    input.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "CapsLock",
        code: "CapsLock",
        modifierCapsLock: true,
        bubbles: true,
      }),
    );
  });
  isTrue(r.container.textContent!.includes("Caps Lock is on"));

  await act(async () => {
    input.dispatchEvent(
      new KeyboardEvent("keyup", {
        key: "CapsLock",
        code: "CapsLock",
        modifierCapsLock: false,
        bubbles: true,
      }),
    );
  });
  isFalse(r.container.textContent!.includes("Caps Lock is on"));

  // Pressing mousedown on a bottom-row control prevents blur.
  const switchBtn = r.getByTitle("Switch the current interface layout.");
  const mousedownEvent = new MouseEvent("mousedown", {
    bubbles: true,
    cancelable: true,
  });
  switchBtn.dispatchEvent(mousedownEvent);
  isTrue(mousedownEvent.defaultPrevented);

  // Switch layout: Normal -> Compact (no keyboard) -> Bare (no indicators, STILL has NextVerseOffer) -> Normal.
  await act(async () => {
    fireEvent.click(switchBtn);
  });
  isNull(r.container.querySelector(`#${names.keyboard}`));
  isNotNull(r.container.querySelector(`#${names.speed}`));

  await act(async () => {
    fireEvent.click(r.getByTitle("Switch the current interface layout."));
  });
  isNull(r.container.querySelector(`#${names.keyboard}`));
  isNull(r.container.querySelector(`#${names.speed}`));
  isNotNull(r.container.querySelector(`#${names.textInput}`));
  // Bare view keeps NextVerseOffer!
  isNotNull(r.container.querySelector('a[href^="/read/"]'));

  await act(async () => {
    fireEvent.click(r.getByTitle("Switch the current interface layout."));
  });
  isNotNull(r.container.querySelector(`#${names.keyboard}`));
  isNotNull(r.container.querySelector(`#${names.speed}`));

  // Clicking "Show a guided tour with help slides." renders PracticeTour!
  isNull(
    document.body.textContent?.includes("Learn to Type Faster") ? true : null,
  );
  await act(async () => {
    fireEvent.click(r.getByTitle("Show a guided tour with help slides."));
  });
  isTrue(document.body.textContent!.includes("Learn to Type Faster"));

  r.unmount();
});

test("KeyElementCache reuses the exact same ReactElement reference for unchanged keys across keystrokes", () => {
  const keyboard = loadKeyboard(Layout.EN_US);
  const layout = buildKeyboardLayout(keyboard);
  const caches = layout.keys.map((model) => new KeyElementCache(model));

  const renderFor = (nextCp: number, depressed: readonly string[]) => {
    const plan = resolveNextKeys(keyboard, nextCp);
    return caches.map((cache) =>
      cache.select(
        plan.roles.get(cache.model.id) ?? null,
        depressed.includes(cache.model.id),
        false,
        false,
      ),
    );
  };

  const before = renderFor("t".codePointAt(0)!, []);
  const after = renderFor("e".codePointAt(0)!, ["KeyT"]);
  let reused = 0;
  let changed = 0;
  for (let i = 0; i < before.length; i++) {
    if (before[i] === after[i]) {
      reused += 1;
    } else {
      changed += 1;
    }
  }
  // Only KeyT (old next -> depressed) and KeyE (idle -> new next) changed; every other key reused its exact element!
  equal(changed, 2);
  equal(reused, layout.keys.length - 2);
});

test("the hint names the Alt that types the letter: the right one, whichever hand types the key", () => {
  const german = loadKeyboard(Layout.DE_DE, Geometry.ISO_102);
  for (const [char, key] of [
    ["[", "Digit8"],
    ["]", "Digit9"],
    ["@", "KeyQ"],
    ["{", "Digit7"],
  ]) {
    const plan = resolveNextKeys(german, char.codePointAt(0)!);
    deepEqual(plan.primary, [key], char);
    deepEqual(plan.modifiers, ["AltRight"], char);
  }
  // No level of its own on the right Alt: nothing to hold but Shift.
  const us = loadKeyboard(Layout.EN_US);
  deepEqual(resolveNextKeys(us, 0x5b).modifiers, []);
  deepEqual(resolveNextKeys(us, 0x7b).modifiers, ["ShiftLeft"]);
});

test("a letter's details open from the keyboard, and the typing keeps its focus and its keys", async () => {
  const state = makeLessonState(new Settings(), 5);
  const keys: string[] = [];
  const onKey = ({ key }: KeyboardEvent) => {
    keys.push(key);
  };
  window.addEventListener("keydown", onKey);
  const r = render(
    <TestProviders settings={state.settings}>
      <textarea />
      <LettersIndicators
        lessonKeys={state.lessonKeys}
        streakList={state.streakList}
        keyStatsMap={state.keyStatsMap}
        settings={state.settings}
      />
    </TestProviders>,
  );
  const popups = document.getElementById("root")!;
  const tiles = [...r.container.querySelectorAll<HTMLElement>(".gt-lk")];
  const press = (key: string) =>
    fireEvent.keyDown(document.activeElement!, { key });
  // By number: an assertion that fails on an element prints the whole document.
  const focused = () => tiles.findIndex((e) => e === document.activeElement);
  const tabStops = () => tiles.flatMap((e, i) => (e.tabIndex === 0 ? [i] : []));

  // One stop on the way through the page, not one for every letter.
  deepEqual(tabStops(), [0]);
  equal(popups.children.length, 0);

  act(() => {
    tiles[0].focus();
  });
  press("Enter"); // Keybr's own Enter, on the window, would go back to the typing.
  equal(popups.children.length, 1);
  equal(tiles[0].getAttribute("aria-expanded"), "true");
  isTrue(
    document.getElementById(tiles[0].getAttribute("aria-describedby")!) != null,
  );

  act(() => {
    press("ArrowRight");
  });
  equal(focused(), 1);
  deepEqual(tabStops(), [1]);
  equal(tiles[0].getAttribute("aria-expanded"), "false");
  // Coming to a letter is enough, as pointing at it is.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 350));
  });
  equal(popups.children.length, 1);
  equal(tiles[1].getAttribute("aria-expanded"), "true");

  press("Escape"); // Keybr's own Escape starts the lesson over.
  equal(popups.children.length, 0);
  equal(focused(), 1);
  deepEqual(keys, []);
  press("Escape"); // Nothing to close: it is Keybr's again.
  deepEqual(keys, ["Escape"]);

  act(() => {
    press("End");
  });
  equal(focused(), tiles.length - 1);
  act(() => {
    press("ArrowRight"); // The last one.
  });
  equal(focused(), tiles.length - 1);
  act(() => {
    press("Home");
  });
  equal(focused(), 0);
  keys.length = 0;
  fireEvent.keyDown(tiles[0], { key: "ArrowRight", ctrlKey: true }); // Keybr's.
  fireEvent.keyDown(tiles[0], { key: "x" });
  deepEqual(keys, ["ArrowRight", "x"]);
  equal(focused(), 0);

  // Leaving closes it.
  press("Enter");
  equal(popups.children.length, 1);
  act(() => {
    r.container.querySelector("textarea")!.focus();
  });
  equal(popups.children.length, 0);

  // A mouse on a letter leaves the caret where it is.
  isFalse(fireEvent.mouseDown(tiles[3]));

  r.unmount();
  window.removeEventListener("keydown", onKey);
});
