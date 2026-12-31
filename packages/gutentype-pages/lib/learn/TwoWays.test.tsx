/* The Learn half of ISC-203: the next chapter for accuracy or for speed, and the one pressed is kept for Read. */
import { afterEach, test } from "node:test";
import { keptStore, type Mark, type WaysToType } from "@gutentype/engine";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { deepEqual, equal, isFalse, isNull, isTrue } from "rich-assert";
import { TestProviders } from "../providers.test-helper.tsx";
import { RowWays } from "./RowWays.tsx";
import { Ways } from "./TwoWays.tsx";
import { chapterAt, coachOf, typedVerses } from "./work.test-helper.ts";

afterEach(cleanup);

const accuracy: Mark = { lever: "accuracy", at: 0.98, above: false };
const speed: Mark = { lever: "speed", at: 101.3 * 5, above: true };
const ways: WaysToType = {
  accuracy: { mark: accuracy, worth: 14.4 },
  speed: { mark: speed, worth: 0 },
  suggested: "accuracy",
};

const show = (props: Partial<Parameters<typeof Ways>[0]> = {}) =>
  render(
    <TestProviders>
      <Ways
        ways={ways}
        best={chapterAt(9, 101.3, 96)}
        next={{ name: "Acts 14", path: "/read/acts/14?verse=1" }}
        onChoose={() => {}}
        {...props}
      />
    </TestProviders>,
  ).container;
const waysOf = (root: HTMLElement) => [
  ...root.querySelectorAll<HTMLElement>("[data-gt=way-to-type]"),
];

test("ISC-203: both ways have their mark, what holding it would do to the score, and a button", () => {
  const root = show();
  equal(root.querySelector("h3")!.textContent, "Acts 14, two ways");
  deepEqual(
    waysOf(root).map((li) => [
      li.querySelector("p")!.textContent,
      li.querySelector("a")!.textContent,
      li.querySelector("a")!.getAttribute("href"),
    ]),
    [
      [
        "98% right or better, at any speed. Kept up for 100 verses, that is 14 more on your score.",
        "Type for accuracy",
        "/read/acts/14?verse=1",
      ],
      [
        "Faster than 101.3 words a minute, your best chapter (Acts 9). Kept up for 100 verses, that leaves your score where it is.",
        "Type for speed",
        "/read/acts/14?verse=1",
      ],
    ],
  );
});

test("ISC-203: one is suggested, in words as well as by its button", () => {
  for (const suggested of ["accuracy", "speed"] as const) {
    const marked = waysOf(show({ ways: { ...ways, suggested } })).filter(
      ({ textContent }) => textContent!.includes("Suggested"),
    );
    deepEqual(
      marked.map(({ dataset }) => dataset.lever),
      [suggested],
    );
    isTrue(marked[0].querySelector("a")!.classList.contains("gt-btn--main"));
    cleanup();
  }
});

test("a mark that would cost score says so, and one that is not the best chapter's names no chapter", () => {
  const root = show({
    ways: { ...ways, speed: { mark: speed, worth: -3 } },
    best: chapterAt(9, 88, 96),
  });
  const [, second] = waysOf(root);
  isTrue(
    second.textContent!.includes(
      "You type above that now: only just making it for 100 verses is 3 less on your score.",
    ),
  );
  isFalse(second.textContent!.includes("best chapter"));
});

test("ISC-203: the way pressed on Learn is the one kept for Read, under the page's owner", async () => {
  const { container } = render(
    <TestProviders>
      <RowWays
        coach={coachOf(typedVerses(120), { owner: "person" })}
        open={true}
        onToggle={() => {}}
      />
    </TestProviders>,
  );
  await act(async () => {});
  isNull(keptStore.mark("person"));
  deepEqual(
    waysOf(container).map(({ dataset }) => dataset.lever),
    ["accuracy", "speed"],
  );
  for (const li of waysOf(container)) {
    fireEvent.click(li.querySelector("a")!);
    equal(keptStore.mark("person")!.lever, li.dataset.lever);
  }
  isNull(keptStore.mark(null));
  keptStore.forget("person");
});
