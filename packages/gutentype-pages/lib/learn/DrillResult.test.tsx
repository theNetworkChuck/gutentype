import { afterEach, test } from "node:test";
import { Pack } from "@gutentype/content";
import { type DrillResult as KeptDrill } from "@gutentype/engine";
import { cleanup, render } from "@testing-library/react";
import { deepEqual, equal, isFalse, isTrue } from "rich-assert";
import { TestProviders } from "../providers.test-helper.tsx";
import {
  DrillResult,
  drillTitle,
  missesChange,
  missesText,
  speedChange,
} from "./DrillResult.tsx";
import { dayText } from "./format.ts";

afterEach(cleanup);

const place = { pack: "bsb", book: "acts", chapter: 13 };
const at = Date.now();

const item = (
  word: string,
  was: number,
  now: number | null,
  passed = true,
) => ({
  ...place,
  verse: 14,
  word,
  before: { speed: was * 5, misses: 1.4 },
  drilled: now == null ? null : { speed: now * 5, misses: passed ? 0 : 2 },
  passed,
});

const result = (items: KeptDrill["items"]): KeptDrill => ({
  id: "a",
  at,
  request: { kind: "words", ...place },
  finished: true,
  passed: items.every(({ passed }) => passed),
  items,
});

function show(kept: KeptDrill) {
  const { container } = render(
    <TestProviders>
      <DrillResult result={kept} pack={Pack.BSB} onAgain={() => {}} />
    </TestProviders>,
  );
  const words = (el: Element) => el.textContent!.replace(/\s+/g, " ").trim();
  return {
    container,
    top: () => words(container.querySelector("h2")!),
    line: () => words(container.querySelector("h2 + p")!),
    rows: () =>
      [...container.querySelectorAll("tbody tr")].map((tr) =>
        [...tr.children].map(words),
      ),
    ways: () =>
      [...container.querySelectorAll<HTMLElement>("[data-way]")].map(
        (way) => way.dataset.way,
      ),
  };
}

test("ISC-199: each word has its numbers before and in the drill, and a word and a shape for the change", () => {
  const { container, top, line, rows, ways } = show(
    result([
      item("Pisidian", 38, 66),
      item("entirety", 62, 60),
      item("fulfilled", 51, 51.04),
    ]),
  );
  equal(top(), "Passed. All 3 words.");
  equal(line(), `Each one clean 3 times in a row, on ${dayText(at)}.`);
  deepEqual(rows(), [
    [
      "Pisidian",
      "was 38.0 now 66.0 a minute",
      "was 1.4 now 0 misses",
      "faster",
    ],
    [
      "entirety",
      "was 62.0 now 60.0 a minute",
      "was 1.4 now 0 misses",
      "slower, but clean",
    ],
    [
      "fulfilled",
      "was 51.0 now 51.0 a minute",
      "was 1.4 now 0 misses",
      "as fast",
    ],
  ]);
  deepEqual(ways(), ["up", "down", "same"]);
  isFalse(/sample/i.test(container.textContent!), "ISC-192");
});

test("ISC-199: a word that did not pass says so, and the drill does not say it passed", () => {
  const { top, line, rows, ways } = show(
    result([
      item("Pisidian", 38, 66),
      item("entirety", 62, 70, false),
      item("fulfilled", 51, 50, false),
    ]),
  );
  equal(top(), "1 of 3 words passed.");
  equal(
    line(),
    `The rest did not come clean 3 times in a row within 12 rounds on ${dayText(at)}. They can wait for another day.`,
  );
  deepEqual(rows()[1].at(-1), "faster, not passed");
  deepEqual(rows()[2].at(-1), "slower, not passed");
  deepEqual(ways(), ["up", "up", "down"]);
});

test("ISC-199: a word that no round could time has its numbers before, and no speed and no change", () => {
  const { top, rows, ways } = show(
    result([item("Pisidian", 38, null), item("entirety", 62, null, false)]),
  );
  equal(top(), "1 of 2 words passed.");
  deepEqual(rows(), [
    [
      "Pisidian",
      "38.0 a minute before",
      "1.4 misses before",
      "clean, but not timed",
    ],
    [
      "entirety",
      "62.0 a minute before",
      "1.4 misses before",
      "not timed, not passed",
    ],
  ]);
  deepEqual(ways(), ["same", "same"]);
});

test("the change is of the numbers as shown, and fewer misses is up", () => {
  equal(speedChange(300, 300.1).direction, "same");
  deepEqual(speedChange(300, 330), { direction: "up", words: "faster" });
  deepEqual(missesChange(5, 1), { direction: "up", words: "fewer misses" });
  deepEqual(missesChange(1, 2), { direction: "down", words: "more misses" });
  equal(missesChange(1.02, 1).direction, "same");
  equal(missesText(0.44), "0.4");
  equal(missesText(2), "2");
});

test("a drill is called what Learn calls it", () => {
  equal(
    drillTitle({ kind: "words", ...place }),
    "The words that cost you most in Acts 13",
  );
  equal(
    drillTitle({ kind: "spot", spot: { level: "word", value: "synagogue" } }),
    "The word “synagogue”",
  );
  isTrue(drillTitle({ kind: "clean" }).length > 0);
});
