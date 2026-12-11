/* eslint-disable react-hooks/set-state-in-effect -- the body is Keybr's own, kept line for line. */
import { LineTemplate } from "@keybr/page-typing-test/lib/components/LineTemplate.tsx";
import { TestProgress } from "@keybr/page-typing-test/lib/components/TestProgress.tsx";
import * as styles from "@keybr/page-typing-test/lib/components/TestScreen.module.less";
import { Toolbar } from "@keybr/page-typing-test/lib/components/Toolbar.tsx";
import {
  type TextGenerator,
  TextGeneratorLoader,
} from "@keybr/page-typing-test/lib/generators/index.ts";
import {
  Session,
  type TestResult,
} from "@keybr/page-typing-test/lib/session/index.ts";
import {
  type CompositeSettings,
  useCompositeSettings,
} from "@keybr/page-typing-test/lib/settings.ts";
import { views } from "@keybr/page-typing-test/lib/views.tsx";
import { Screen } from "@keybr/pages-shared";
import { Feedback, type LineList, makeStats } from "@keybr/textinput";
import { useSoundPlayer } from "@keybr/textinput-sounds";
import { TextArea } from "@keybr/textinput-ui";
import { Box, type Focusable, Spacer, useView } from "@keybr/widget";
import { useEffect, useRef, useState } from "react";

/*
 * Swapped in for Keybr's page-typing-test/lib/components/TestScreen.tsx: the same test, with the wrong-key mark and, on a
 * narrow window, shorter lines (Keybr's 55 letters need 900 pixels), which break if the window gets narrower still.
 */
export function TestScreen() {
  return (
    <TextGeneratorLoader>
      {(generator) => (
        <Controller generator={generator} mark={generator.mark()} />
      )}
    </TextGeneratorLoader>
  );
}
TestScreen.displayName = "GutentypeInkTestScreen";

function Controller({
  generator,
  mark,
}: {
  generator: TextGenerator;
  mark: unknown;
}) {
  const { setView } = useView(views);
  const settings = useCompositeSettings();
  const focusRef = useRef<Focusable>(null);
  const player = useSoundPlayer();
  const [session, setSession] = useState(() => nextTest(settings, generator));
  const [lines, setLines] = useState<LineList>(Session.emptyLines);
  const [miss, setMiss] = useState(false);
  const [progress, setProgress] = useState(Session.emptyProgress);
  useEffect(() => {
    generator.reset(mark);
    const session = nextTest(settings, generator);
    setSession(session);
    setLines(session.getLines());
    setMiss(false);
  }, [settings, generator, mark]);
  return (
    <Screen>
      <Toolbar
        onConfigure={() => {
          setView("settings");
        }}
        onChange={() => {
          focusRef.current?.focus();
        }}
      />
      <Spacer size={10} />
      <Box alignItems="center" justifyContent="center">
        <div className={styles.text} data-gt-miss={miss ? "" : undefined}>
          <TextArea
            focusRef={focusRef}
            settings={settings.textDisplay}
            lines={lines}
            wrap={true}
            onFocus={() => {
              generator.reset(mark);
              const session = nextTest(settings, generator);
              setSession(session);
              setLines(session.getLines());
              setMiss(false);
            }}
            onKeyDown={session.handleKeyDown}
            onKeyUp={session.handleKeyUp}
            onInput={(event) => {
              const { feedback, progress, completed } =
                session.handleInput(event);
              setLines(session.getLines());
              setProgress(progress);
              setMiss(feedback === Feedback.Failed);
              player(feedback);
              if (completed) {
                setView("report", { result: makeResult(session) });
              }
            }}
            lineTemplate={LineTemplate}
          />
          <TestProgress progress={progress} />
        </div>
      </Box>
    </Screen>
  );
}

function nextTest(settings: CompositeSettings, generator: TextGenerator) {
  return new Session(
    { ...settings, numLines: 5, numCols: lineLength() },
    generator,
  );
}

/** Keybr's line length, or what a narrow window has room for at the typing size. */
function lineLength() {
  const letter = window.innerWidth > 760 ? 16.2 : 12;
  const room = window.innerWidth - (window.innerWidth > 760 ? 124 : 72);
  return Math.max(16, Math.min(55, Math.floor(room / letter)));
}

function makeResult(session: Session): TestResult {
  const steps = session.getSteps();
  const events = session.getEvents();
  return {
    stats: makeStats(steps),
    steps,
    events,
  };
}
