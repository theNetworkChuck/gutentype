import { after, test } from "node:test";
import { daysStore } from "@gutentype/challenge";
import { FakeIntlProvider } from "@keybr/intl";
import { KeyboardProvider } from "@keybr/keyboard";
import { type PageData, PageDataContext } from "@keybr/pages-shared";
import {
  FakeResultContext,
  type KeyStats,
  type KeyStatsMap,
  ResultFaker,
  SpeedUnit,
  uiProps,
} from "@keybr/result";
import { FakeSettingsContext, Settings } from "@keybr/settings";
import { ExplainerBoundary } from "@keybr/widget";
import { render } from "@testing-library/react";
import { deepEqual, equal, isNotNull, isTrue } from "rich-assert";
import { ProfileContent } from "./ProfilePage.tsx";

// The page reads the days, and asks for them again as long as it is open.
after(() => {
  daysStore.close();
});

function fakeKeyStatsMap(
  resultCount: number,
  labels: readonly string[] = ["O", "A", "T", "E"],
): KeyStatsMap {
  const faker = new ResultFaker();
  const results = Array.from({ length: resultCount }, () => faker.nextResult());
  const letters = labels.map((label) => ({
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

function renderProfile(
  resultCount: number,
  labels?: readonly string[],
  settings = new Settings(),
  keyStatsMap = fakeKeyStatsMap(resultCount, labels),
) {
  return render(
    <FakeIntlProvider>
      <PageDataContext.Provider value={{ publicUser: {} } as PageData}>
        <FakeSettingsContext initialSettings={settings}>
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

test("ProfileContent renders readouts, speed & accuracy SVG chart, key bars in unlock order, and detailed charts", () => {
  const r = renderProfile(10);
  try {
    isNotNull(r.queryByText("All time"));
    isNotNull(r.queryByText("Today"));
    isNotNull(r.queryByText("Speed and accuracy"));
    isNotNull(r.queryByText("Speed by key"));
    isNotNull(r.queryByText("Accuracy Streaks"));
    const plot = r.container.querySelector(".gt-chart__plot");
    const axisX = r.container.querySelector(".gt-chart__x");
    isNotNull(plot);
    isNotNull(axisX);
    equal(plot!.getAttribute("dir"), "ltr");
    equal(axisX!.getAttribute("dir"), "ltr");
    isNotNull(r.container.querySelector(".gt-chart .gt-line--speed"));
    isNotNull(r.container.querySelector(".gt-chart .gt-line--accuracy"));
    isNotNull(r.container.querySelector(".gt-chart .gt-mark--speed"));
    isNotNull(r.container.querySelector(".gt-chart .gt-mark--accuracy"));
    isTrue(r.container.querySelectorAll("svg.gt-chart__key").length === 2);
    const barLabels = [...r.container.querySelectorAll("ul.gt-bars li")].map(
      (li) => li.querySelector("span")?.textContent,
    );
    equal(barLabels.join(","), "E,T,O,A");
    const readoutValues = [
      ...r.container.querySelectorAll(".gt-readout b"),
    ].map((b) => b.textContent ?? "");
    isTrue(readoutValues.every((v) => !/\b(wpm|cpm)\b/i.test(v)));
    isTrue(r.container.querySelectorAll("canvas").length >= 5);
  } finally {
    r.unmount();
  }
});

test("ProfileContent renders empty state with 6 of 26 letters unlocked on a fresh profile", () => {
  const r = renderProfile(0);
  try {
    isNotNull(r.queryByText("All time"));
    isNotNull(
      r.queryByText(
        /Finish a Learn lesson to see speed and accuracy over time/,
      ),
    );
    isNotNull(r.queryByText("No per-key speeds yet."));
    const bandStats = r.container.querySelector(".gt-band__stats");
    isNotNull(bandStats);
    isTrue(/6\s+of\s+26\s+letters unlocked/.test(bandStats!.textContent ?? ""));
  } finally {
    r.unmount();
  }
});

test("ProfileContent keeps real letters unlocked count when key group switches to digits", () => {
  const r = renderProfile(0, [
    "0",
    "1",
    "2",
    "3",
    "4",
    "5",
    "6",
    "7",
    "8",
    "9",
  ]);
  try {
    const bandStats = r.container.querySelector(".gt-band__stats");
    isNotNull(bandStats);
    isTrue(/6\s+of\s+26\s+letters unlocked/.test(bandStats!.textContent ?? ""));
  } finally {
    r.unmount();
  }
});

test("a lesson with no key right shows 0% accuracy, and no lesson shows N/A", () => {
  const accuracies = (count: number) => {
    const map = fakeKeyStatsMap(count);
    const results = map.results.map(
      (result) =>
        Object.create(result, { accuracy: { value: 0 } }) as typeof result,
    );
    const r = renderProfile(count, undefined, undefined, { ...map, results });
    try {
      return [...r.container.querySelectorAll(".gt-readout")]
        .slice(0, 6) // All time.
        .filter((e) => /accuracy/i.test(e.querySelector("small")!.textContent!))
        .map((e) => e.querySelector("b")!.textContent);
    } finally {
      r.unmount();
    }
  };
  deepEqual(accuracies(1), ["0%", "0%"]);
  deepEqual(accuracies(0), ["N/A", "N/A"]);
});

test("top and average speed say the unit the person picked", () => {
  for (const unit of SpeedUnit.ALL) {
    for (const resultCount of [10, 0]) {
      const r = renderProfile(
        resultCount,
        undefined,
        new Settings().set(uiProps.speedUnit, unit),
      );
      try {
        const names = [...r.container.querySelectorAll(".gt-readout small")]
          .map((name) => name.textContent)
          .filter((name) => /speed/i.test(name!));
        deepEqual(names, [
          `Top speed, ${unit.id}`,
          `Average speed, ${unit.id}`,
          `Top speed, ${unit.id}`, // Today.
          `Average speed, ${unit.id}`,
        ]);
      } finally {
        r.unmount();
      }
    }
  }
});

test("the chart's axis names each end's lesson, and one lesson once", () => {
  for (const [count, names, label] of [
    [1, ["Lesson 1"], /^Speed is \d+ words a minute in lesson 1; /],
    [2, ["Lesson 1", "Lesson 2"], /over the last 2 lessons; /],
    [40, ["Lesson 11", "Lesson 40"], /over the last 30 lessons; /],
  ] as const) {
    const r = renderProfile(count);
    try {
      deepEqual(
        [...r.container.querySelectorAll(".gt-chart__x span")].map(
          (name) => name.textContent,
        ),
        names,
      );
      const plot = r.container.querySelector(".gt-chart__plot svg");
      isTrue(label.test(plot!.getAttribute("aria-label")!));
    } finally {
      r.unmount();
    }
  }
});
