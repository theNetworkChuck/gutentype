/*
 * "What to work on": what is listed, in what order, with what beside it (ISC-189), the answer for little typing
 * (ISC-191), and that nothing is said where this browser holds no keystrokes (ISC-192).
 */
import { afterEach, test } from "node:test";
import { drillPath, learnKeysPath } from "@gutentype/content";
import {
  type CoachSpot,
  type Comparison,
  type Doing,
  type History,
  type HistoryView,
  type Stretch,
} from "@gutentype/engine";
import { cleanup, render, waitFor } from "@testing-library/react";
import {
  deepEqual,
  equal,
  isFalse,
  isNotNull,
  isNull,
  isTrue,
} from "rich-assert";
import { TestProviders } from "../providers.test-helper.tsx";
import { typedHistory } from "./coach-truth.test-helper.ts";
import { type KeysRight, keysRight, RowWork, WorkList } from "./RowWork.tsx";
import { coachOf, day, now, typedVerses } from "./work.test-helper.ts";

afterEach(cleanup);

const level = (wordsAMinute: number, missRate: number, days: number) => ({
  speed: wordsAMinute * 5,
  missRate,
  samples: 32,
  from: now - (days + 5) * day,
  to: now - days * day,
});

const spotOf = (
  spot: CoachSpot["spot"],
  name: string,
  ms: number,
  rest: Partial<CoachSpot> = {},
): CoachSpot => ({
  spot,
  name,
  against: "own-past",
  was: level(86, 0.02, 40),
  now: level(71, 0.02, 0),
  cost: { ms, misses: 0 },
  reason: "slower than it was",
  open: true,
  closedAt: null,
  ...rest,
});

const comma = spotOf(
  { level: "pattern", value: "after-comma" },
  "The key after a comma",
  4000,
);
const capitals = spotOf(
  { level: "symbol", value: "capitals" },
  "Capital letters",
  2300,
  {
    reason: "slower than your own capitals were",
    cost: { ms: 2300, misses: 1 },
  },
);
const letterB = spotOf({ level: "letter", value: "b" }, "The letter b", 1500, {
  now: level(86, 0.071, 0),
  cost: { ms: 1500, misses: 2 },
  reason: "missed more than before",
});

const right: KeysRight = {
  was: 0.975,
  now: 0.961,
  before: { from: now - 40 * day, to: now - day },
  day: { from: now, to: now },
  isToday: true,
  cost: { misses: 12, ms: 3000 },
};

const long = typedVerses(120);

const list = (
  props: Partial<Parameters<typeof WorkList>[0]> = {},
): HTMLElement =>
  render(
    <TestProviders>
      <WorkList
        history={long}
        spots={[]}
        right={null}
        worst={null}
        next={null}
        today={now}
        {...props}
      />
    </TestProviders>,
  ).container;

const items = (root: HTMLElement) => [
  ...root.querySelectorAll<HTMLElement>("[data-gt=work-item]"),
];
const names = (root: HTMLElement) =>
  items(root).map((item) => item.querySelector("h3")!.textContent);

test("ISC-189: every item has its cost, its was and now with when, its reason and one button to its own drill", () => {
  const root = list({ spots: [comma, capitals, letterB], right });
  deepEqual(names(root), [
    "The key after a comma",
    "Keys right",
    "Capital letters",
    "The letter b",
  ]);
  const costs = items(root).map(
    (item) => item.querySelector("[data-gt=work-cost]")!.textContent,
  );
  deepEqual(costs, [
    "4 seconds in a 40-verse chapter",
    "12 more misses in a 40-verse chapter",
    "2.3 seconds, with 1 missed key in a 40-verse chapter",
    "1.5 seconds, with 2 missed keys in a 40-verse chapter",
  ]);
  for (const item of items(root)) {
    equal(item.querySelectorAll("a.gt-btn").length, 1);
    isNotNull(item.querySelector("[data-way=down] [data-sym=down]"));
    isTrue(
      /: (Nov|Dec) \d+ to (Nov|Dec) \d+\. Now: Dec \d+( to Dec \d+)?\.$/.test(
        item.querySelector("[data-gt=work-when]")!.textContent!,
      ),
    );
  }
  const [first, keys, second, third] = items(root);
  isTrue(first.textContent!.includes("was 86.0now 71.0a minute"));
  isTrue(first.textContent!.includes("slower than it was"));
  isTrue(keys.textContent!.includes("was 97.5%now 96.1%"));
  isTrue(second.textContent!.includes("slower than your own capitals were"));
  isTrue(third.textContent!.includes("was 2.0%now 7.1%missed"));
  isFalse(third.textContent!.includes("a minute")); // Its speed did not change.
  equal(
    second.querySelector("a")!.getAttribute("href"),
    drillPath({ kind: "spot", spot: capitals.spot }),
  );
  equal(
    keys.querySelector("a")!.getAttribute("href"),
    drillPath({ kind: "clean" }),
  );
});

test("ISC-189: five at most, the dearest first, whatever they are", () => {
  const spots = [6000, 5000, 4000, 2000, 1000].map((ms, i) =>
    spotOf({ level: "letter", value: "abcde"[i] }, `Letter ${i + 1}`, ms),
  );
  deepEqual(names(list({ spots, right })), [
    "Letter 1",
    "Letter 2",
    "Letter 3",
    "Keys right",
    "Letter 4",
  ]);
});

test("ISC-189: a spot worse than his own kind says so beside what it is compared with", () => {
  const root = list({ spots: [{ ...comma, against: "own-kind" }] });
  isTrue(root.textContent!.includes("Your other typing of its kind: "));
});

test("ISC-188: a listed capital says it is only compared with his own capitals", () => {
  const said = "A capital needs Shift";
  isTrue(list({ spots: [capitals] }).textContent!.includes(said));
  isFalse(list({ spots: [comma] }).textContent!.includes(said));
});

test("ISC-189: where nothing is worse the row says so and offers a drill on the chapter typed last", () => {
  const next = {
    kind: "words",
    pack: "bsb",
    book: "acts",
    chapter: 3,
  } as const;
  const root = list({ next });
  equal(items(root).length, 0);
  isTrue(
    root
      .querySelector("[data-gt=work-nothing]")!
      .textContent!.startsWith("Nothing is worse than it was"),
  );
  const buttons = root.querySelectorAll("a.gt-btn");
  equal(buttons.length, 1);
  equal(buttons[0].textContent, "Drill words from Acts 3");
  equal(buttons[0].getAttribute("href"), drillPath(next));
});

test("a spot that came back is under the list, with a tick and the day, and counts for nothing in it", () => {
  const root = list({
    spots: [comma, { ...letterB, open: false, closedAt: now - 2 * day }],
  });
  deepEqual(names(root), ["The key after a comma"]);
  const closed = root.querySelector("[data-gt=work-closed]")!;
  isNotNull(closed.querySelector("[data-sym=tick]"));
  isTrue(
    closed.textContent!.startsWith("The letter b: back to normal since Dec 28"),
  );
});

test("ISC-189: keys right is an item only where today is worse by at least a missed key a chapter", () => {
  const { length } = long.typings;
  const part = (accuracy: number, from: number, to: number): Stretch => ({
    ...{ speed: 450, accuracy, verses: 30, days: 1, missed: null },
    ...{ from, to },
  });
  const usual = part(0.98, now - 9 * day, now - day);
  const doing = (accuracy: number, way: "same" | "down"): Doing => {
    const today = part(accuracy, now, now);
    const against: Comparison = {
      now: today,
      before: usual,
      speed: { by: 0, least: 1, way: "same" },
      accuracy: { by: accuracy - usual.accuracy, least: 0.001, way },
    };
    return {
      ...{ today, isToday: true, todayAgainst: against },
      ...{ week: today, weekAgainst: null, usual },
    };
  };
  const item = keysRight(long, doing(0.96, "down"))!;
  // 2% of the 75 or so characters of a verse, 40 times.
  const characters = long.typings[length - 1].length!;
  equal(item.cost.misses, Math.round(0.02 * characters * 40));
  // Each counts by what a missed key took over one typed right, and a minute's stop before one is no part of that.
  const slow = 1000;
  const putRight = {
    ...long,
    typings: long.typings.map((typing, i) => ({
      ...typing,
      record: {
        ...typing.record!,
        keys: typing.record!.keys.map((key, at) => ({
          ...key,
          ms: at === 0 ? 0 : i === 110 ? 60_000 : key.wrong ? slow : 100,
        })),
      },
    })),
  };
  equal(
    keysRight(putRight, doing(0.96, "down"))!.cost.ms,
    item.cost.misses * (slow - 100),
  );
  isNull(keysRight(long, doing(0.96, "same")));
  isNull(keysRight(long, doing(0.9799, "down")));
  isNull(keysRight(typedVerses(99), doing(0.96, "down")));
  isNull(keysRight(long, null));
});

const row = (history = long, view: Partial<HistoryView> = {}) => {
  const { container } = render(
    <TestProviders>
      <RowWork coach={coachOf(history, view)} open={true} onToggle={() => {}} />
    </TestProviders>,
  );
  return {
    line: container.querySelector("summary > span")!.textContent!,
    inside: container.querySelector<HTMLElement>("details > div")!,
  };
};

/** What the row says while it is closed, once the page has drawn it. */
async function closedLine(history: History): Promise<string> {
  const { container } = render(
    <TestProviders>
      <RowWork coach={coachOf(history)} open={false} onToggle={() => {}} />
    </TestProviders>,
  );
  const said = () => container.querySelector("summary > span")!.textContent!;
  await waitFor(() => {
    isFalse(said() === "Reading your verses");
  });
  isNull(container.querySelector("details > div"));
  const line = said();
  cleanup();
  return line;
}

const slowComma = {
  spot: { level: "pattern", value: "after-comma" },
  slowdown: 2.4,
  missRate: 0.05,
} as const;
const slowThe = {
  spot: { level: "word", value: "the" },
  slowdown: 2.2,
  missRate: 0.05,
} as const;
const slowCapitals = {
  spot: { level: "symbol", value: "capitals" },
  slowdown: 2,
  missRate: 0.05,
} as const;

for (const [who, count, lately, first] of [
  ["1 verse", 1, undefined, /^Acts 13:1$/],
  ["12 verses", 12, undefined, /^Acts 13:\d+$/],
  ["87 verses", 87, undefined, /^Acts 1[23]:\d+$/],
  ["530 verses, nothing worse", 530, undefined, null],
  [
    "530 verses, slower at a comma and at “the”",
    530,
    { verses: 100, seed: 7, weaknesses: [slowComma, slowThe] },
    /^The word “the”$/,
  ],
  [
    "530 verses, slower at capitals as well",
    530,
    { verses: 100, seed: 7, weaknesses: [slowComma, slowThe, slowCapitals] },
    /^The word “the”$/,
  ],
  [
    "530 verses, slower at capitals alone",
    530,
    { verses: 100, seed: 7, weaknesses: [slowCapitals] },
    /capital/i,
  ],
  [
    "530 verses, more missed keys today",
    530,
    { verses: 30, seed: 9, missRate: 0.07 },
    /^Keys right$/,
  ],
] as const) {
  test(`ISC-184: the closed line is the first thing the open row says: ${who}`, async () => {
    const history = await typedHistory(count, { lately });
    const line = await closedLine(history);
    const { line: open, inside } = row(history);
    equal(line, open);
    const [item] = items(inside);
    if (first == null) {
      isTrue(item == null);
      equal(line, "Nothing is worse than it was");
      isTrue(
        inside
          .querySelector("[data-gt=work-nothing]")!
          .textContent!.startsWith(line),
      );
      return;
    }
    const name = item.querySelector("h3")!.textContent!;
    isTrue(first.test(name), name);
    isTrue(line.startsWith(name), `${line} | ${name}`);
    const cost = item.querySelector("[data-gt=work-cost] b")!.textContent!;
    isTrue(line.includes(cost), `${line} | ${cost}`);
  });
}

for (const count of [1, 12]) {
  test(`ISC-191: after ${count} of his verses the row names the one with the most missed keys and nothing smaller`, () => {
    const history = typedVerses(count, count, { missRate: 0.08 });
    const most = Math.max(...history.typings.map(({ missed }) => missed!));
    const verses = history.typings
      .filter(({ missed }) => missed === most)
      .map(({ verse }) => `Acts 1:${verse}`);
    const { line, inside } = row(history);
    const [name, ...others] = names(inside);
    deepEqual(others, []);
    isTrue(verses.includes(name!));
    const keys = `${most} missed key${most === 1 ? "" : "s"}`;
    equal(
      inside.querySelector("[data-gt=work-cost]")!.textContent,
      `${keys} in one verse`,
    );
    equal(line, `${name}, with ${keys}`);
    isFalse(/letter|word|pattern|capital|comma/i.test(inside.textContent!));
  });
}

test("ISC-191: that verse has the clean drill as its one button", () => {
  const verse = { pack: "bsb", book: "acts", chapter: 13, verse: 33 };
  const root = list({
    history: typedVerses(12),
    worst: { verse: { ...verse, misses: 5 }, drill: true },
  });
  deepEqual(names(root), ["Acts 13:33"]);
  const buttons = root.querySelectorAll("a.gt-btn");
  equal(buttons.length, 1);
  equal(buttons[0].getAttribute("href"), drillPath({ kind: "clean" }));
});

test("ISC-192: with no keystrokes in this browser the row says so in one line, with the way to them and no number", () => {
  const history = typedVerses(120, 0);
  for (const [owner, href] of [
    [null, "/account"],
    ["person", learnKeysPath],
  ] as const) {
    const { line, inside } = row(history, { owner });
    equal(inside.children.length, 1);
    isTrue(inside.textContent!.startsWith("This browser holds no keystrokes"));
    equal(inside.querySelector("a")!.getAttribute("href"), href);
    isFalse(/\d/.test(line + inside.textContent));
    cleanup();
  }
});

test("until everything has answered the row does not say that something is missing", () => {
  for (const history of [typedVerses(0), typedVerses(120, 0)]) {
    for (const view of [
      { pending: true, complete: false },
      { pending: false, complete: false },
    ]) {
      const { line, inside } = row(history, view);
      equal(line, "Reading your verses");
      equal(inside.textContent, "Reading your verses.");
      cleanup();
    }
  }
  // The account did not answer: what this browser holds is what there is.
  isTrue(
    row(typedVerses(120, 0), {
      complete: false,
      failed: true,
    }).inside.textContent!.startsWith("This browser holds no keystrokes"),
  );
});

test("with nothing typed in Read the row says that and leads there", () => {
  const { line, inside } = row(typedVerses(0));
  equal(line, "Nothing typed in Read yet");
  equal(inside.querySelector("a")!.getAttribute("href"), "/read");
});
