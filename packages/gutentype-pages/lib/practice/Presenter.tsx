import { TodayLine } from "@gutentype/challenge";
import { activePack } from "@gutentype/content";
import { TypingLegend, TypingScreen } from "@gutentype/ink";
import {
  Controls,
  type IInputEvent,
  type IKeyboardEvent,
  type LessonState,
  type LineList,
  ModifierState,
  names,
  PracticeTour,
  TextArea,
  type TextDisplaySettings,
  views,
} from "@gutentype/ink/lib/practice-kit.ts";
import { VerseLesson } from "@gutentype/lesson";
import { showTypingScreen } from "@gutentype/pages/lib/learn/helpers.ts";
import {
  LettersIndicators,
  TopIndicators,
} from "@gutentype/pages/lib/practice/Indicators.tsx";
import { DeferredKeyboardPresenter } from "@gutentype/pages/lib/practice/KeyboardPresenter.tsx";
import * as styles from "@gutentype/pages/lib/practice/Practice.module.less";
import { VerseLessonLayout } from "@gutentype/pages/lib/practice/VerseLessonLayout.tsx";
import { NextVerseOffer } from "@gutentype/read";
import { type KeyId } from "@keybr/keyboard";
import { LearningRate, lessonProps, LessonType, Target } from "@keybr/lesson";
import { Screen } from "@keybr/pages-shared";
import { enumProp, Preferences } from "@keybr/settings";
import { type Focusable, useView, Zoomer } from "@keybr/widget";
import {
  createRef,
  memo,
  type MouseEvent,
  PureComponent,
  type ReactNode,
  type RefObject,
  useMemo,
} from "react";

type Props = {
  readonly state: LessonState;
  readonly lines: LineList;
  readonly depressedKeys: readonly KeyId[];
  readonly onResetLesson: () => void;
  readonly onSkipLesson: () => void;
  readonly onKeyDown: (ev: IKeyboardEvent) => void;
  readonly onKeyUp: (ev: IKeyboardEvent) => void;
  readonly onInput: (ev: IInputEvent) => void;
};

type State = {
  readonly view: View;
  readonly tour: boolean;
  readonly focus: boolean;
  readonly capsLock: boolean;
};

enum View {
  Normal = 1,
  Compact = 2,
  Bare = 3,
}

function getNextView(view: View): View {
  switch (view) {
    case View.Normal:
      return View.Compact;
    case View.Compact:
      return View.Bare;
    case View.Bare:
      return View.Normal;
  }
}

const propView = enumProp("prefs.practice.view", View, View.Normal);

/** One element for every layout, so that a keystroke never draws it. */
const TYPING_FOOT = (
  <>
    <TypingLegend />
    <TodayLine id={names.dailyGoal} />
  </>
);
const EMPTY_KEYS: readonly string[] = [];

const MemoTextArea = memo(function MemoTextArea({
  zoomerId,
  focusRef,
  settings,
  lines,
  size,
  demo,
  capsLock,
  onFocus,
  onBlur,
  onKeyDown,
  onKeyUp,
  onInput,
}: {
  readonly zoomerId: string;
  readonly focusRef: RefObject<Focusable | null>;
  readonly settings: TextDisplaySettings;
  readonly lines: LineList;
  readonly size: "X0" | "X1" | "X2" | "X3";
  readonly demo: boolean;
  readonly capsLock: boolean;
  readonly onFocus: () => void;
  readonly onBlur: () => void;
  readonly onKeyDown: (ev: IKeyboardEvent) => void;
  readonly onKeyUp: (ev: IKeyboardEvent) => void;
  readonly onInput: (ev: IInputEvent) => void;
}): ReactNode {
  // Invalidates React.memo when Caps Lock toggles while focused so TextArea re-renders its banner immediately.
  void capsLock;
  return (
    <Zoomer id={zoomerId}>
      <TextArea
        focusRef={focusRef}
        settings={settings}
        lines={lines}
        size={size}
        demo={demo}
        onFocus={onFocus}
        onBlur={onBlur}
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
        onInput={onInput}
      />
    </Zoomer>
  );
});

/*
 * Swapped in for Keybr's page-practice/lib/practice/Presenter.tsx.
 * Arranges Learn in the approved ink-look order: readouts, dark
 * typing screen with meta + legend + today's goal, dynamic HTML keyboard, letters row
 * + legend + current-key/streak mono line, and bottom row with NextVerseOffer,
 * Controls, and Settings. Keeps all 7 tour IDs, focusRef, 3 views, and Zoomer.
 */
export class Presenter extends PureComponent<Props, State> {
  static displayName = "GutentypeInkPresenter";

  readonly focusRef = createRef<Focusable>();

  /** The whole typing screen was brought into view since the text was taken up. */
  shown = false;

  override state: State = {
    view: Preferences.get(propView),
    tour: false,
    focus: false,
    capsLock: ModifierState.capsLock,
  };

  override componentDidMount() {
    ModifierState.initialize();
    window.addEventListener("keydown", this.syncCapsLock);
    window.addEventListener("keyup", this.syncCapsLock);
    if (this.props.state.settings.isNew) {
      this.setState({
        view: View.Normal,
        tour: true,
      });
    }
  }

  override componentDidUpdate(before: Props) {
    // The next lesson can be a line longer than the last, and push the foot off the screen again.
    if (this.shown && before.state !== this.props.state) {
      showTypingScreen(document.getElementById(names.textInput));
    }
  }

  override componentWillUnmount() {
    window.removeEventListener("keydown", this.syncCapsLock);
    window.removeEventListener("keyup", this.syncCapsLock);
  }

  syncCapsLock = () => {
    if (this.state.capsLock !== ModifierState.capsLock) {
      this.setState({ capsLock: ModifierState.capsLock });
    }
  };

  override render() {
    const {
      props: { state, lines, depressedKeys },
      state: { view, tour, focus },
      handleResetLesson,
      handleSkipLesson,
      handleKeyDown,
      handleKeyUp,
      handleInput,
      handleFocus,
      handleBlur,
      handleChangeView,
      handleHelp,
      handleTourClose,
    } = this;
    const isFocused = tour || focus;
    const capsLock = ModifierState.capsLock;
    const toggledKeys =
      ModifierState.modifiers.length > 0 ? ModifierState.modifiers : EMPTY_KEYS;
    if (state.lesson instanceof VerseLesson) {
      // One layout whatever the view, so no lesson of the engine is ever without its reason (ISC-154).
      return (
        <VerseLessonLayout
          lesson={state.lesson}
          at={state.lesson.at}
          foot={TYPING_FOOT}
          onResetLesson={handleResetLesson}
          onSkipLesson={handleSkipLesson}
        >
          <MemoTextArea
            zoomerId="TextArea/Verse"
            focusRef={this.focusRef}
            settings={state.textDisplaySettings}
            lines={lines}
            size="X0"
            demo={false}
            capsLock={capsLock}
            onFocus={handleFocus}
            onBlur={handleBlur}
            onKeyDown={handleKeyDown}
            onKeyUp={handleKeyUp}
            onInput={handleInput}
          />
        </VerseLessonLayout>
      );
    }
    switch (view) {
      case View.Normal:
        return (
          <NormalLayout
            state={state}
            lines={lines}
            focus={isFocused}
            tour={tour}
            capsLock={capsLock}
            focusRef={this.focusRef}
            depressedKeys={depressedKeys}
            toggledKeys={toggledKeys}
            onChangeView={handleChangeView}
            onResetLesson={handleResetLesson}
            onSkipLesson={handleSkipLesson}
            onHelp={handleHelp}
            onFocus={handleFocus}
            onBlur={handleBlur}
            onKeyDown={handleKeyDown}
            onKeyUp={handleKeyUp}
            onInput={handleInput}
            tourOverlay={tour && <PracticeTour onClose={handleTourClose} />}
          />
        );
      case View.Compact:
        return (
          <CompactLayout
            state={state}
            lines={lines}
            focus={isFocused}
            tour={tour}
            capsLock={capsLock}
            focusRef={this.focusRef}
            onChangeView={handleChangeView}
            onResetLesson={handleResetLesson}
            onSkipLesson={handleSkipLesson}
            onHelp={handleHelp}
            onFocus={handleFocus}
            onBlur={handleBlur}
            onKeyDown={handleKeyDown}
            onKeyUp={handleKeyUp}
            onInput={handleInput}
          />
        );
      case View.Bare:
        return (
          <BareLayout
            state={state}
            lines={lines}
            focus={isFocused}
            tour={tour}
            capsLock={capsLock}
            focusRef={this.focusRef}
            onChangeView={handleChangeView}
            onResetLesson={handleResetLesson}
            onSkipLesson={handleSkipLesson}
            onHelp={handleHelp}
            onFocus={handleFocus}
            onBlur={handleBlur}
            onKeyDown={handleKeyDown}
            onKeyUp={handleKeyUp}
            onInput={handleInput}
          />
        );
    }
  }

  handleResetLesson = () => {
    this.props.onResetLesson();
    this.focusRef.current?.focus();
  };

  handleSkipLesson = () => {
    this.props.onSkipLesson();
    this.focusRef.current?.focus();
  };

  handleKeyDown = (ev: IKeyboardEvent) => {
    if (this.state.capsLock !== ModifierState.capsLock) {
      this.setState({ capsLock: ModifierState.capsLock });
    }
    if (this.state.focus) {
      this.props.onKeyDown(ev);
    }
  };

  handleKeyUp = (ev: IKeyboardEvent) => {
    if (this.state.capsLock !== ModifierState.capsLock) {
      this.setState({ capsLock: ModifierState.capsLock });
    }
    if (this.state.focus) {
      this.props.onKeyUp(ev);
    }
  };

  handleInput = (ev: IInputEvent) => {
    if (this.state.focus) {
      if (!this.shown) {
        // The first key since the text was taken up: measured once, not at every key (ISC-89).
        this.shown = true;
        showTypingScreen(document.getElementById(names.textInput));
      }
      this.props.onInput(ev);
    }
  };

  handleFocus = () => {
    this.shown = false;
    this.setState(
      {
        focus: true,
        capsLock: ModifierState.capsLock,
      },
      () => {
        this.props.onResetLesson();
      },
    );
  };

  handleBlur = () => {
    this.setState(
      {
        focus: false,
      },
      () => {
        this.props.onResetLesson();
      },
    );
  };

  handleChangeView = () => {
    this.setState(
      ({ view }) => {
        const nextView = getNextView(view);
        Preferences.set(propView, nextView);
        return { view: nextView };
      },
      () => {
        this.props.onResetLesson();
        this.focusRef.current?.focus();
      },
    );
  };

  handleHelp = () => {
    this.setState(
      {
        view: View.Normal,
        tour: true,
      },
      () => {
        this.props.onResetLesson();
        this.focusRef.current?.blur();
      },
    );
  };

  handleTourClose = () => {
    this.setState(
      {
        view: View.Normal,
        tour: false,
      },
      () => {
        this.props.onResetLesson();
        this.focusRef.current?.focus();
      },
    );
  };
}

function lessonSourceLabel(state: LessonState): string {
  const lessonType = state.settings.get(lessonProps.type);
  switch (lessonType) {
    case LessonType.GUIDED:
      return `real words from the ${activePack(state.settings).info.short}`;
    case LessonType.CUSTOM:
      return "custom text";
    case LessonType.WORDLIST:
      return "word list";
    case LessonType.BOOKS:
      return "book text";
    case LessonType.CODE:
      return "code practice";
    case LessonType.NUMBERS:
      return "numbers practice";
    default:
      return `real words from the ${activePack(state.settings).info.short}`;
  }
}

function useTypingMeta(
  state: LessonState,
  focus: boolean,
): readonly [ReactNode, ReactNode] {
  return useMemo(() => {
    const isGuided = state.settings.get(lessonProps.type) === LessonType.GUIDED;
    const focusedKey = isGuided ? state.lessonKeys.findFocusedKey() : null;
    const rem =
      focusedKey != null
        ? LearningRate.from(focusedKey.samples, new Target(state.settings))
            ?.remainingLessons
        : undefined;
    const left = (
      <>
        Lesson <b>{state.summaryStats.count + 1}</b> ·{" "}
        {lessonSourceLabel(state)}
        {focusedKey != null && (
          <>
            {" "}
            · this lesson&apos;s key: <b>{focusedKey.letter.label}</b>
          </>
        )}
      </>
    );
    const right =
      rem != null && Number.isFinite(rem)
        ? `about ${rem} ${rem === 1 ? "lesson" : "lessons"} to the next key`
        : focus
          ? "Type to practice"
          : "Click or press Enter to start";
    return [left, right] as const;
  }, [state, focus]);
}

function handlePreventBlur(event: MouseEvent<HTMLDivElement>): void {
  event.preventDefault();
}

const BottomRow = memo(function BottomRow({
  showOffer = true,
  showSettings = true,
  onChangeView,
  onResetLesson,
  onSkipLesson,
  onHelp,
}: {
  readonly showOffer?: boolean;
  readonly showSettings?: boolean;
  readonly onChangeView: () => void;
  readonly onResetLesson: () => void;
  readonly onSkipLesson: () => void;
  readonly onHelp: () => void;
}): ReactNode {
  const { setView } = useView(views);
  return (
    <div className={styles.bottomRow} onMouseDown={handlePreventBlur}>
      {showOffer && <NextVerseOffer />}
      <div className={styles.controlsWrap}>
        <Controls
          onChangeView={onChangeView}
          onResetLesson={onResetLesson}
          onSkipLesson={onSkipLesson}
          onHelp={onHelp}
        />
      </div>
      {showSettings && (
        <button
          type="button"
          className="gt-chipbtn gt-only-desk"
          onClick={() => {
            setView("settings");
          }}
        >
          Settings
        </button>
      )}
    </div>
  );
});

function NormalLayout({
  state,
  lines,
  focus,
  tour,
  capsLock,
  focusRef,
  depressedKeys,
  toggledKeys,
  onChangeView,
  onResetLesson,
  onSkipLesson,
  onHelp,
  onFocus,
  onBlur,
  onKeyDown,
  onKeyUp,
  onInput,
  tourOverlay,
}: {
  readonly state: LessonState;
  readonly lines: LineList;
  readonly focus: boolean;
  readonly tour: boolean;
  readonly capsLock: boolean;
  readonly focusRef: RefObject<Focusable | null>;
  readonly depressedKeys: readonly string[];
  readonly toggledKeys: readonly string[];
  readonly onChangeView: () => void;
  readonly onResetLesson: () => void;
  readonly onSkipLesson: () => void;
  readonly onHelp: () => void;
  readonly onFocus: () => void;
  readonly onBlur: () => void;
  readonly onKeyDown: (ev: IKeyboardEvent) => void;
  readonly onKeyUp: (ev: IKeyboardEvent) => void;
  readonly onInput: (ev: IInputEvent) => void;
  readonly tourOverlay: ReactNode;
}) {
  const meta = useTypingMeta(state, focus);
  return (
    <Screen>
      <div className={styles.stack}>
        <TopIndicators summaryStats={state.summaryStats} />
        <TypingScreen id={names.textInput} meta={meta} foot={TYPING_FOOT}>
          <MemoTextArea
            zoomerId="TextArea/Normal"
            focusRef={focusRef}
            settings={state.textDisplaySettings}
            lines={lines}
            size="X0"
            demo={tour}
            capsLock={capsLock}
            onFocus={onFocus}
            onBlur={onBlur}
            onKeyDown={onKeyDown}
            onKeyUp={onKeyUp}
            onInput={onInput}
          />
        </TypingScreen>
        <div id={names.keyboard} className={styles.kbHost}>
          <Zoomer id="Keyboard/Normal">
            <DeferredKeyboardPresenter
              focus={focus}
              depressedKeys={depressedKeys}
              toggledKeys={toggledKeys}
              suffix={state.suffix}
              lastLesson={state.lastLesson}
              lessonKeys={state.lessonKeys}
            />
          </Zoomer>
        </div>
        <LettersIndicators
          lessonKeys={state.lessonKeys}
          streakList={state.streakList}
          keyStatsMap={state.keyStatsMap}
          settings={state.settings}
        />
        <BottomRow
          onChangeView={onChangeView}
          onResetLesson={onResetLesson}
          onSkipLesson={onSkipLesson}
          onHelp={onHelp}
        />
      </div>
      {tourOverlay}
    </Screen>
  );
}

function CompactLayout({
  state,
  lines,
  focus,
  tour,
  capsLock,
  focusRef,
  onChangeView,
  onResetLesson,
  onSkipLesson,
  onHelp,
  onFocus,
  onBlur,
  onKeyDown,
  onKeyUp,
  onInput,
}: {
  readonly state: LessonState;
  readonly lines: LineList;
  readonly focus: boolean;
  readonly tour: boolean;
  readonly capsLock: boolean;
  readonly focusRef: RefObject<Focusable | null>;
  readonly onChangeView: () => void;
  readonly onResetLesson: () => void;
  readonly onSkipLesson: () => void;
  readonly onHelp: () => void;
  readonly onFocus: () => void;
  readonly onBlur: () => void;
  readonly onKeyDown: (ev: IKeyboardEvent) => void;
  readonly onKeyUp: (ev: IKeyboardEvent) => void;
  readonly onInput: (ev: IInputEvent) => void;
}) {
  const meta = useTypingMeta(state, focus);
  return (
    <Screen>
      <div className={styles.stack}>
        <TopIndicators summaryStats={state.summaryStats} />
        <TypingScreen id={names.textInput} meta={meta} foot={TYPING_FOOT}>
          <MemoTextArea
            zoomerId="TextArea/Compact"
            focusRef={focusRef}
            settings={state.textDisplaySettings}
            lines={lines}
            size="X1"
            demo={tour}
            capsLock={capsLock}
            onFocus={onFocus}
            onBlur={onBlur}
            onKeyDown={onKeyDown}
            onKeyUp={onKeyUp}
            onInput={onInput}
          />
        </TypingScreen>
        <LettersIndicators
          lessonKeys={state.lessonKeys}
          streakList={state.streakList}
          keyStatsMap={state.keyStatsMap}
          settings={state.settings}
        />
        <BottomRow
          onChangeView={onChangeView}
          onResetLesson={onResetLesson}
          onSkipLesson={onSkipLesson}
          onHelp={onHelp}
        />
      </div>
    </Screen>
  );
}

function BareLayout({
  state,
  lines,
  focus,
  tour,
  capsLock,
  focusRef,
  onChangeView,
  onResetLesson,
  onSkipLesson,
  onHelp,
  onFocus,
  onBlur,
  onKeyDown,
  onKeyUp,
  onInput,
}: {
  readonly state: LessonState;
  readonly lines: LineList;
  readonly focus: boolean;
  readonly tour: boolean;
  readonly capsLock: boolean;
  readonly focusRef: RefObject<Focusable | null>;
  readonly onChangeView: () => void;
  readonly onResetLesson: () => void;
  readonly onSkipLesson: () => void;
  readonly onHelp: () => void;
  readonly onFocus: () => void;
  readonly onBlur: () => void;
  readonly onKeyDown: (ev: IKeyboardEvent) => void;
  readonly onKeyUp: (ev: IKeyboardEvent) => void;
  readonly onInput: (ev: IInputEvent) => void;
}) {
  const meta = useTypingMeta(state, focus);
  return (
    <Screen>
      <div className={styles.bareStack}>
        <TypingScreen id={names.textInput} meta={meta} foot={TYPING_FOOT}>
          <MemoTextArea
            zoomerId="TextArea/Bare"
            focusRef={focusRef}
            settings={state.textDisplaySettings}
            lines={lines}
            size="X2"
            demo={tour}
            capsLock={capsLock}
            onFocus={onFocus}
            onBlur={onBlur}
            onKeyDown={onKeyDown}
            onKeyUp={onKeyUp}
            onInput={onInput}
          />
        </TypingScreen>
        <BottomRow
          showOffer={true}
          showSettings={false}
          onChangeView={onChangeView}
          onResetLesson={onResetLesson}
          onSkipLesson={onSkipLesson}
          onHelp={onHelp}
        />
      </div>
    </Screen>
  );
}
