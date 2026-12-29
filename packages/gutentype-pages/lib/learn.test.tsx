/*
 * Learn at `/learn`: one plain line naming the Bible and the translation (ISC-30), one button to typing (ISC-29), the
 * tour cleared before practice mounts (ISC-69), and the lesson-ten counter.
 */
import { afterEach, test } from "node:test";
import { fakeAdapter } from "@fastr/fetch";
import { counterPath, learnLine, Pack } from "@gutentype/content";
import { LessonState, Progress } from "@gutentype/ink/lib/practice-kit.ts";
import { KeyboardProvider, Layout, loadKeyboard } from "@keybr/keyboard";
import { CustomTextLesson, lessonProps } from "@keybr/lesson";
import { FakeResultContext, type Result, ResultContext } from "@keybr/result";
import { Settings, useSettings } from "@keybr/settings";
import { useView, ViewSwitch } from "@keybr/widget";
import { act, fireEvent, render } from "@testing-library/react";
import { lazy } from "react";
import { Route, Routes } from "react-router";
import {
  deepEqual,
  equal,
  isFalse,
  isNotNull,
  isNull,
  isTrue,
} from "rich-assert";
import { LearnView, LessonTenCounter } from "./index.ts";
import { focusPracticeText } from "./learn/helpers.ts";
import { learnViews } from "./learn/LearnPractice.tsx";
import { Presenter } from "./practice/Presenter.tsx";
import { TestProviders } from "./providers.test-helper.tsx";

const seen: boolean[] = [];

function PracticeProbe() {
  const { settings } = useSettings();
  seen.push(settings.isNew);
  return <textarea aria-label="practice text" />;
}

afterEach(() => {
  document.getElementById("root")?.remove();
});

test("Learn's line names the Bible and the active translation, then one button to typing", async () => {
  const r = render(
    <TestProviders settings={new Settings(undefined, true)}>
      <LearnView practice={<PracticeProbe />} />
    </TestProviders>,
  );
  await act(async () => {});
  isNotNull(r.queryByText(learnLine(Pack.BSB)));
  const start = r.getByRole("button", { name: "Start typing" });
  fireEvent.click(start);
  equal(document.activeElement, r.getByLabelText("practice text"));
  r.unmount();
});

test("ISC-29: Start typing pressed before the practice is here takes the text up once it is", async () => {
  for (const pressed of [true, false]) {
    let arrive = () => {};
    const Late = lazy(
      () =>
        new Promise<{ default: typeof PracticeProbe }>((resolve) => {
          arrive = () => {
            resolve({ default: PracticeProbe });
          };
        }),
    );
    const r = render(
      <TestProviders>
        <LearnView practice={<Late />} />
      </TestProviders>,
    );
    if (pressed) {
      isNull(r.queryByLabelText("practice text"));
      fireEvent.click(r.getByRole("button", { name: "Start typing" }));
    }
    await act(async () => {
      arrive();
    });
    equal(
      document.activeElement === r.getByLabelText("practice text"),
      pressed,
    );
    r.unmount();
  }
});

function ToSettings() {
  const { setView } = useView(learnViews);
  return (
    <button
      type="button"
      onClick={() => {
        setView("settings");
      }}
    >
      To settings
    </button>
  );
}

test("ISC-160: Learn's settings have no Start typing, which could start nothing there", async (t) => {
  // The settings ask for the letter model, which this test does not need.
  fakeAdapter.on.ANY("*").reply(() => new Promise(() => {}));
  t.after(() => {
    fakeAdapter.reset();
  });
  const r = render(
    <TestProviders>
      <LearnView
        practice={
          <FakeResultContext initialResults={[]}>
            <ViewSwitch views={{ ...learnViews, practice: ToSettings }} />
          </FakeResultContext>
        }
      />
    </TestProviders>,
  );
  await act(async () => {});
  const start = () => r.queryByRole("button", { name: "Start typing" });
  isNotNull(start());
  await act(async () => {
    fireEvent.click(r.getByRole("button", { name: "To settings" }));
  });
  isNull(r.queryByRole("button", { name: "To settings" }));
  isNull(start());
  r.unmount();
});

test("Start typing brings the whole typing screen into view, today's line at its foot included", () => {
  const shown: Element[] = [];
  const screen = document.createElement("div");
  screen.className = "gt-type";
  screen.innerHTML = "<textarea></textarea><div data-gt='today'></div>";
  for (const each of [screen, screen.firstElementChild!]) {
    each.scrollIntoView = () => void shown.push(each);
  }
  const root = document.createElement("div");
  root.append(screen);
  isTrue(focusPracticeText(root));
  deepEqual(shown, [screen]);
});

test("first visit clears isNew and does not auto-open PracticeTour, while manual tour trigger opens it", async () => {
  if (document.getElementById("root") == null) {
    const root = document.createElement("div");
    root.id = "root";
    document.body.appendChild(root);
  }
  seen.length = 0;
  function RealPresenterProbe() {
    const { settings } = useSettings();
    seen.push(settings.isNew);
    const keyboard = loadKeyboard(Layout.EN_US);
    const withText = settings.set(
      lessonProps.customText.content,
      "the light shines",
    );
    const letters = [..."etaoinshrdlcumwfgypbvkjxqz"].map((ch, i) => ({
      codePoint: ch.codePointAt(0)!,
      value: ch,
      label: ch.toUpperCase(),
      f: (26 - i) / 26,
      toString: () => ch,
    }));
    const lesson = new CustomTextLesson(withText, keyboard, {
      language: keyboard.layout.language,
      letters,
      nextWord: () => "the",
    } as any);
    const state = new LessonState(new Progress(withText, lesson), () => {});
    return (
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
    );
  }

  const r = render(
    <TestProviders settings={new Settings(undefined, true)}>
      <LearnView practice={<RealPresenterProbe />} />
    </TestProviders>,
  );
  await act(async () => {});
  // First visit clears isNew before Presenter mounts and does NOT render PracticeTour.
  deepEqual([...new Set(seen)], [false]);
  isFalse(document.body.textContent!.includes("Learn to Type Faster"));

  // Clicking "Show a guided tour with help slides." manually renders PracticeTour.
  await act(async () => {
    fireEvent.click(r.getByTitle("Show a guided tour with help slides."));
  });
  isTrue(document.body.textContent!.includes("Learn to Type Faster"));
  r.unmount();
});

test("Learn sends nobody away, and tells a phone that Read works best there", async () => {
  const r = render(
    <TestProviders path="/learn">
      <Routes>
        <Route
          path="/learn"
          element={<LearnView practice={<PracticeProbe />} />}
        />
      </Routes>
    </TestProviders>,
  );
  await act(async () => {});
  isNotNull(r.queryByLabelText("practice text"));
  equal(r.getByRole("link", { name: "Read" }).getAttribute("href"), "/read");
  r.unmount();
});

test("the tenth result sends one anonymous lesson-ten count", () => {
  localStorage.clear();
  const requests: { url: string; init: RequestInit | undefined }[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    requests.push({ url, init });
    return new Response(null, { status: 204 });
  }) as typeof fetch;
  try {
    const results = (n: number) => Array.from({ length: n }) as Result[];
    const view = (n: number) => (
      <ResultContext.Provider
        value={{
          results: results(n),
          appendResults: () => {},
          clearResults: () => {},
        }}
      >
        <LessonTenCounter />
      </ResultContext.Provider>
    );
    const r = render(view(9));
    equal(requests.length, 0);
    r.rerender(view(10));
    r.rerender(view(11));
    equal(requests.length, 1);
    equal(requests[0].url, counterPath("lesson-ten"));
    equal(requests[0].init?.credentials, "omit");
    equal(requests[0].init?.body, undefined);
    r.unmount();
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("an account that already has many results does not count again", () => {
  localStorage.clear();
  let count = 0;
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    count++;
    return new Response(null, { status: 204 });
  }) as typeof fetch;
  try {
    const r = render(
      <ResultContext.Provider
        value={{
          results: Array.from({ length: 40 }) as Result[],
          appendResults: () => {},
          clearResults: () => {},
        }}
      >
        <LessonTenCounter />
      </ResultContext.Provider>,
    );
    equal(count, 0);
    r.unmount();
  } finally {
    globalThis.fetch = realFetch;
  }
});
