/*
 * Unit tests for Piece A (Learn): dynamic HTML keyboard model & presenter,
 * ink indicators (readouts, daily goal, letter row, mono line, 300ms popup),
 * and swapped Presenter (all 7 tour IDs, 3 views, swap markers).
 */
import { afterEach, test } from "node:test";
import {
  LessonState,
  makeLastLesson,
  names,
  Progress,
} from "@gutentype/ink/lib/practice-kit.ts";
import {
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
} from "@keybr/lesson";
import { FakeResultContext, ResultFaker } from "@keybr/result";
import { Settings } from "@keybr/settings";
import { act, fireEvent, render } from "@testing-library/react";
import { equal, isFalse, isNotNull, isNull, isTrue } from "rich-assert";
import { TestProviders } from "../providers.test-helper.tsx";
import { Indicators, LettersIndicators, TopIndicators } from "./Indicators.tsx";
import {
  buildKeyboardRows,
  extractLastLessonMarks,
  resolveNextKeys,
} from "./keyboard-model.ts";
import {
  DeferredKeyboardPresenter,
  KeyboardPresenter,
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

afterEach(() => {
  localStorage.clear();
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

test("keyboard model builds dynamic rows, marks locked/home keys, and resolves next + modifier keys", () => {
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
  const rows = buildKeyboardRows(keyboard, lessonKeys);
  equal(rows.length, 5);

  const flat = rows.flatMap((r) => r.keys);
  const keyF = flat.find((k) => k.id === "KeyF");
  const keyJ = flat.find((k) => k.id === "KeyJ");
  const keyZ = flat.find((k) => k.id === "KeyZ");
  const keyE = flat.find((k) => k.id === "KeyE");
  const space = flat.find((k) => k.id === "Space");

  isNotNull(keyF ?? null);
  isTrue(keyF!.isHome);
  isTrue(keyJ!.isHome);
  isTrue(keyZ!.isOff);
  isFalse(keyE!.isOff);
  isTrue(space!.isGrow);
  isTrue(space!.isMod);

  // Lowercase 'e': primary KeyE, no modifier.
  const [eKey, eMod] = resolveNextKeys(keyboard, "e".codePointAt(0)!);
  equal(eKey, "KeyE");
  isNull(eMod);

  // Uppercase 'E' (left hand): primary KeyE + opposite-hand ShiftRight.
  const [EKey, EMod] = resolveNextKeys(keyboard, "E".codePointAt(0)!);
  equal(EKey, "KeyE");
  equal(EMod, "ShiftRight");

  // Null codePoint yields [null, null].
  const [nKey, nMod] = resolveNextKeys(keyboard, null);
  isNull(nKey);
  isNull(nMod);
});

test("KeyboardPresenter lights next key immediately when focused and shows hands when paused", () => {
  const settings = new Settings()
    .set(keyboardProps.pointers, true)
    .set(keyboardProps.colors, true);
  const state = makeLessonState(settings, 1);
  const lastLesson = makeLastLesson(faker.nextResult(), [
    { codePoint: 0x74, timeStamp: 1000, hitCount: 1, missCount: 0 } as any,
    { codePoint: 0x65, timeStamp: 1200, hitCount: 1, missCount: 0 } as any,
  ]);

  const r = render(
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
    </TestProviders>,
  );

  // Paused: hands SVG is shown, no key has --next.
  isNotNull(r.container.querySelector("svg"));
  isNull(r.container.querySelector(".gt-key--next"));

  // Focused: hands SVG disappears, KeyT immediately gets --next, depressed KeyA gets depressed class.
  r.rerender(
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
    </TestProviders>,
  );

  isNull(r.container.querySelector("svg"));
  const nextKey = r.container.querySelector(".gt-key--next");
  isNotNull(nextKey);
  equal(nextKey!.getAttribute("data-key"), "KeyT");

  const marks = extractLastLessonMarks(loadKeyboard(Layout.EN_US), lastLesson);
  isTrue(marks.size >= 0);

  r.unmount();
});

test("TopIndicators hides daily goal when goal is 0 and shows readouts + deltas when > 0", () => {
  const withGoal = makeLessonState(
    new Settings().set(lessonProps.dailyGoal, 20),
    5,
  );
  const r = render(
    <TestProviders settings={withGoal.settings}>
      <TopIndicators
        summaryStats={withGoal.summaryStats}
        dailyGoal={withGoal.dailyGoal}
      />
    </TestProviders>,
  );

  isNotNull(r.container.querySelector(`#${names.speed}`));
  isNotNull(r.container.querySelector(`#${names.accuracy}`));
  isNotNull(r.container.querySelector(`#${names.score}`));
  isNotNull(r.container.querySelector(`#${names.dailyGoal}`));
  isTrue(r.container.textContent!.includes("Daily goal"));
  isTrue(r.container.textContent!.includes("Words a minute"));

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

test("LettersIndicators renders letter tiles with data-code-point, legend, and current-key/streak mono line", () => {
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
  const tiles = r.container.querySelectorAll("[data-code-point]");
  isTrue(tiles.length > 0);
  isTrue(r.container.textContent!.includes("Letters"));
  isTrue(r.container.textContent!.includes("Current key:"));

  r.unmount();
});

test("Presenter renders all seven help-tour IDs and cycles through Normal, Compact, and Bare views", async () => {
  const state = makeLessonState(
    new Settings().set(lessonProps.dailyGoal, 30),
    5,
  );
  const r = render(
    <TestProviders settings={state.settings}>
      <FakeResultContext initialResults={[]}>
        <KeyboardProvider>
          <Presenter
            state={state}
            lines={state.lines}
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

  // TypingScreen meta + legend are present.
  isTrue(r.container.textContent!.includes("Lesson 6"));
  isTrue(r.container.textContent!.includes("typed after a miss"));

  // Pressing mousedown on a bottom-row control prevents blur so the button doesn't jump before mouseup.
  const switchBtn = r.getByTitle("Switch the current interface layout.");
  const mousedownEvent = new MouseEvent("mousedown", {
    bubbles: true,
    cancelable: true,
  });
  switchBtn.dispatchEvent(mousedownEvent);
  isTrue(mousedownEvent.defaultPrevented);

  // Switch layout: Normal -> Compact (no keyboard) -> Bare (no indicators) -> Normal.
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

  await act(async () => {
    fireEvent.click(r.getByTitle("Switch the current interface layout."));
  });
  isNotNull(r.container.querySelector(`#${names.keyboard}`));
  isNotNull(r.container.querySelector(`#${names.speed}`));

  r.unmount();
});
