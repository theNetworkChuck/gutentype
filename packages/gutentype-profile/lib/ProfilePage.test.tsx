import { test } from "node:test";
import { FakeIntlProvider } from "@keybr/intl";
import { KeyboardProvider } from "@keybr/keyboard";
import { type PageData, PageDataContext } from "@keybr/pages-shared";
import {
  FakeResultContext,
  type KeyStats,
  type KeyStatsMap,
  ResultFaker,
} from "@keybr/result";
import { FakeSettingsContext } from "@keybr/settings";
import { ExplainerBoundary } from "@keybr/widget";
import { render } from "@testing-library/react";
import { isNotNull, isTrue } from "rich-assert";
import { ProfileContent } from "./ProfilePage.tsx";

function fakeKeyStatsMap(resultCount: number): KeyStatsMap {
  const faker = new ResultFaker();
  const results = Array.from({ length: resultCount }, () => faker.nextResult());
  const letters = ["E", "T", "A", "O"].map((label) => ({
    codePoint: label.toLowerCase().codePointAt(0)!,
    f: 1,
    label,
  })) as unknown as KeyStatsMap["letters"];
  const items: KeyStats[] = letters.map((letter, idx) => ({
    letter,
    samples:
      resultCount > 0
        ? [
            {
              index: 0,
              timeStamp: Date.now(),
              hitCount: 10,
              missCount: 1,
              timeToType: 200 + idx * 30,
              filteredTimeToType: 200 + idx * 30,
              bestTimeToType: 200 + idx * 30,
            },
          ]
        : [],
    timeToType: resultCount > 0 ? 200 + idx * 30 : null,
    bestTimeToType: resultCount > 0 ? 200 + idx * 30 : null,
  }));
  return {
    letters,
    results,
    get: (letter) => items.find((item) => item.letter === letter) ?? items[0],
    [Symbol.iterator]: () => items[Symbol.iterator](),
  };
}

function renderProfile(resultCount: number) {
  const keyStatsMap = fakeKeyStatsMap(resultCount);
  return render(
    <FakeIntlProvider>
      <PageDataContext.Provider value={{ publicUser: {} } as PageData}>
        <FakeSettingsContext>
          <KeyboardProvider>
            <FakeResultContext initialResults={keyStatsMap.results}>
              <ExplainerBoundary>
                <ProfileContent keyStatsMap={keyStatsMap} />
              </ExplainerBoundary>
            </FakeResultContext>
          </KeyboardProvider>
        </FakeSettingsContext>
      </PageDataContext.Provider>
    </FakeIntlProvider>,
  );
}

test("ProfileContent renders readouts, speed & accuracy SVG chart, key bars, and detailed charts", () => {
  const r = renderProfile(10);
  isNotNull(r.queryByText("All Time Statistics"));
  isNotNull(r.queryByText("Statistics for Today"));
  isNotNull(r.queryByText("Speed and accuracy"));
  isNotNull(r.queryByText("Speed by key"));
  isNotNull(r.queryByText("Accuracy Streaks"));
  isNotNull(r.container.querySelector(".gt-chart .gt-line--speed"));
  isNotNull(r.container.querySelector(".gt-chart .gt-line--accuracy"));
  isNotNull(r.container.querySelector(".gt-chart .gt-mark--speed"));
  isNotNull(r.container.querySelector(".gt-chart .gt-mark--accuracy"));
  isTrue(r.container.querySelectorAll("svg.gt-chart__key").length === 2);
  isTrue(r.container.querySelectorAll("ul.gt-bars li").length === 4);
  isTrue(r.container.querySelectorAll("canvas").length >= 5);
  r.unmount();
});

test("ProfileContent renders empty state without errors when there are no lessons", () => {
  const r = renderProfile(0);
  isNotNull(r.queryByText("All Time Statistics"));
  isNotNull(
    r.queryByText(/Finish a Learn lesson to see speed and accuracy over time/),
  );
  isNotNull(r.queryByText("No per-key speeds yet."));
  r.unmount();
});
