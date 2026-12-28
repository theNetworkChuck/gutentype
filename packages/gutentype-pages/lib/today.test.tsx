/* ISC-103 and ISC-104: Learn and Read fill one goal, and every page says the same about it. */
import { after, test } from "node:test";
import { daysStore, localDate } from "@gutentype/challenge";
import { loadBook, Pack } from "@gutentype/content";
import { ReadChapterPage } from "@gutentype/read";
import { type Result, ResultContext, ResultFaker } from "@keybr/result";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { type ReactNode, useState } from "react";
import { Route, Routes } from "react-router";
import { deepEqual, equal, isNotNull } from "rich-assert";
import { GutentypeHome, LearnView } from "./index.ts";
import { LearnMinutes } from "./learn/LearnMinutes.tsx";
import { TestProviders } from "./providers.test-helper.tsx";

after(() => {
  daysStore.close();
});

let append: (results: readonly Result[]) => void = () => {};

function Results({
  initial,
  children,
}: {
  readonly initial: readonly Result[];
  readonly children: ReactNode;
}) {
  const [results, setResults] = useState(initial);
  append = (more) => setResults((before) => [...before, ...more]);
  return (
    <ResultContext.Provider
      value={{ results, appendResults: append, clearResults: () => {} }}
    >
      {children}
    </ResultContext.Provider>
  );
}

const app = (path: string, practice: ReactNode = null) =>
  render(
    <TestProviders path={path}>
      <Routes>
        <Route path="/" element={<GutentypeHome />} />
        <Route path="/learn" element={<LearnView practice={practice} />} />
        <Route path="/read/:book/:chapter" element={<ReadChapterPage />} />
      </Routes>
    </TestProviders>,
  );

/** Time enough for what the page keeps for a second. */
const settle = () =>
  act(async () => new Promise((resolve) => setTimeout(resolve, 1100)));

/** A lesson of this many minutes, finished now. */
function lesson(minutes: number): Result {
  const [result] = new ResultFaker().nextResultList(1);
  return Object.assign(Object.create(result), {
    time: minutes * 60_000,
    timeStamp: Date.now(),
  });
}

test("10 minutes of Learn and 20 of Read meet the goal of 30, and each page reads the same", async () => {
  await loadBook(Pack.BSB, "john");
  const history = new ResultFaker().nextResultList(5);
  const learn = app(
    "/learn",
    <Results initial={history}>
      <LearnMinutes />
    </Results>,
  );
  await settle();
  equal(daysStore.view().days.length, 0, "the history was counted before");
  await act(async () => {
    append([lesson(10)]);
  });
  await settle();
  equal(daysStore.view().days[0].minutes, 10);
  learn.unmount();

  const chapter = app("/read/john/1");
  await settle();
  const box = chapter.container.querySelector("textarea")!;
  const line = () => chapter.container.querySelector("[data-gt=today]")!;
  equal(line().getAttribute("data-now"), "false");
  // 121 keys 10 seconds apart: 20 minutes between the first and the last.
  for (let i = 0; i <= 120; i++) {
    const event = new InputEvent("input", {
      inputType: "insertText",
      data: "x",
    });
    Object.defineProperty(event, "timeStamp", { value: 1000 + i * 10_000 });
    act(() => {
      fireEvent(box, event);
    });
  }
  await settle();
  deepEqual(daysStore.view().days, [
    { date: localDate(), minutes: 30, goal: 30, met: true },
  ]);
  equal(line().getAttribute("data-now"), "true");
  equal(document.activeElement, box, "the keys stay in the verse");
  isNotNull(chapter.container.querySelector(".gt-type [data-gt=today]"));
  const bar = (root: ParentNode) => ({
    ...root.querySelector<HTMLElement>("[data-gt=goal-bar]")!.dataset,
    words: root.querySelector("[data-gt=goal-bar]")!.textContent!.trim(),
  });
  const read = bar(chapter.container);
  cleanup();

  const front = app("/");
  await settle();
  deepEqual(bar(front.container), read);
  equal(read.words, "Goal met: 30 minutes today");
  cleanup();
});
