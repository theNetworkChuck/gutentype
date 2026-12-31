/*
 * "Ways to improve": one goal a week, the same all week (ISC-202), and the drills with how what they were for has gone in
 * Read since (ISC-200).
 */
import { afterEach, test } from "node:test";
import { drillPath, Pack } from "@gutentype/content";
import {
  createDrillStore,
  createKeptStore,
  type Drill,
  type DrilledThing,
  type DrillResult,
  type GoalProgress,
  type WeekGoal,
  weekOf,
} from "@gutentype/engine";
import { act, cleanup, render } from "@testing-library/react";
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
import { Drilled, DrillList, Drills } from "./DrillList.tsx";
import { RowWays } from "./RowWays.tsx";
import { GoalCard, markText, useWeekGoal } from "./WeekGoal.tsx";
import {
  chapterAt,
  coachOf,
  day,
  now,
  typedVerses,
} from "./work.test-helper.ts";

afterEach(cleanup);

const week = weekOf(now);
const accurate: WeekGoal = {
  week,
  mark: { lever: "accuracy", at: 0.985, above: false },
  chapters: 2,
};
const none: GoalProgress = {
  week: [],
  met: 0,
  done: false,
  ever: [],
  finished: 0,
};

const card = (
  goal: WeekGoal,
  progress: Partial<GoalProgress> = {},
  soFar: Parameters<typeof GoalCard>[0]["soFar"] = null,
  next: Parameters<typeof GoalCard>[0]["next"] = null,
) =>
  render(
    <GoalCard
      goal={goal}
      progress={{ ...none, ...progress }}
      soFar={soFar}
      next={next}
    />,
  ).container;

const part = (root: HTMLElement, name: string) =>
  root.querySelector<HTMLElement>(`[data-gt="${name}"]`);

test("ISC-202: the goal is one sentence on one lever, with its mark to one decimal", () => {
  isTrue(
    card(accurate).textContent!.includes(
      "Finish 2 chapters at 98.5% right or better.",
    ),
  );
  isTrue(
    card({
      week,
      mark: { lever: "speed", at: 95 * 5, above: false },
      chapters: 1,
    }).textContent!.includes(
      "Finish 1 chapter at 95 words a minute or faster.",
    ),
  );
  equal(
    markText({ lever: "speed", at: 506.6, above: true }),
    "faster than 101.3 words a minute",
  );
});

test("ISC-202: a goal of one chapter names the chapter that comes next, until it is met", () => {
  const next = {
    kind: "start",
    book: Pack.BSB.book("john")!,
    chapter: 1,
    verse: 1,
  } as const;
  const one: WeekGoal = { ...accurate, chapters: 1 };
  const said = (...args: Parameters<typeof card>) =>
    card(...args).querySelector("p")!.textContent;
  equal(said(one, {}, null, next), "Finish John 1 at 98.5% right or better.");
  equal(
    said(accurate, {}, null, next),
    "Finish 2 chapters at 98.5% right or better.",
  );
  equal(
    said(one, { met: 1, done: true }, null, next),
    "Finish 1 chapter at 98.5% right or better.",
  );
});

test("ISC-202: it says how many of the week's chapters made it, which they were with their numbers, and how often before", () => {
  const [low, high] = [chapterAt(12, 90, 97.44), chapterAt(13, 88, 98.46)];
  const root = card(accurate, {
    week: [
      { chapter: low, met: false },
      { chapter: high, met: true },
    ],
    met: 1,
    ever: [chapterAt(2, 80, 99), chapterAt(5, 80, 98.5), high],
    finished: 12,
  });
  equal(part(root, "week-goal-met")!.textContent, "1 of 2, until Sunday");
  equal(root.querySelectorAll("[data-gt=week-goal-met] i[data-on]").length, 1);
  isTrue(
    root.textContent!.includes(
      "Finished this week: 2 chapters, 1 at the mark.",
    ),
  );
  // Met or not has a shape and words, never a colour alone.
  deepEqual(
    [...part(root, "week-goal-chapters")!.children].map((li) => [
      li.textContent,
      li.querySelector("[data-sym]")!.getAttribute("data-sym"),
    ]),
    [
      ["Acts 12, 97.4% right: under the mark", "ring"],
      ["Acts 13, 98.5% right: made it", "tick"],
    ],
  );
  equal(
    part(root, "week-goal-ever")!.textContent,
    "You have done it 3 times in 12 chapters: Acts 2, Acts 5 and Acts 13.",
  );
});

test("ISC-202: a met goal is done, and one more chapter does not make it three of two", () => {
  const chapters = [1, 2, 3].map((n) => chapterAt(n, 90, 99));
  const root = card(accurate, {
    week: chapters.map((chapter) => ({ chapter, met: true })),
    met: 3,
    done: true,
    ever: Array.from({ length: 7 }, (_, i) => chapterAt(i + 1, 90, 99)),
    finished: 9,
  });
  equal(part(root, "week-goal-met")!.textContent, "2 of 2, done for this week");
  equal(
    part(root, "week-goal-ever")!.textContent,
    "You have done it 7 times in 9 chapters, most recently Acts 3, Acts 4, Acts 5, Acts 6 and Acts 7.",
  );
});

test("ISC-202: before the first finished chapter it says how the one being typed stands", () => {
  const root = card(
    { ...accurate, chapters: 1 },
    {},
    {
      chapter: { pack: "bsb", book: "acts", chapter: 13 },
      numbers: { speed: 450, accuracy: 0.972 },
    },
  );
  isTrue(root.textContent!.includes("No chapter finished yet this week."));
  isTrue(root.textContent!.includes("So far Acts 13 is at 97.2% right."));
  isNull(part(root, "week-goal-ever"));
});

test("ISC-115: nothing in the goal scolds a week without it or counts a streak", () => {
  const missed = card(accurate, {
    week: [{ chapter: chapterAt(3, 90, 90), met: false }],
    finished: 6,
  }).textContent!;
  isTrue(missed.includes("6 chapters so far, none at this mark yet"));
  isFalse(/streak|badge|points?\b|fail|miss|only|unfortun|try/i.test(missed));
});

const history = typedVerses(120);

test("ISC-202: the goal is kept for the week once everything has answered, and does not move after that", () => {
  const store = createKeptStore(null);
  let shown: WeekGoal | null = null;
  function Probe({ view }: { readonly view: ReturnType<typeof coachOf> }) {
    shown = useWeekGoal(view, store);
    return null;
  }
  const { rerender } = render(
    <Probe view={coachOf(history, { pending: true, complete: false })} />,
  );
  isNull(shown);
  // Only a part of the verses is here: a goal to show, none to keep.
  rerender(
    <Probe view={coachOf(history, { complete: false, failed: true })} />,
  );
  isNotNull(shown);
  isNull(store.goal(null, week));
  rerender(<Probe view={coachOf(history)} />);
  equal(store.goal(null, week), shown);
  isNotNull(shown);
  isNull(store.goal("person", week));
  // The verses change inside the week. The goal does not.
  const kept = shown;
  rerender(<Probe view={coachOf(typedVerses(7, 7, { missRate: 0 }))} />);
  equal(shown, kept);
});

test("ISC-202: a goal already kept for the week is the one shown", () => {
  const store = createKeptStore(null);
  store.keepGoal("person", accurate);
  let shown: WeekGoal | null = null;
  function Probe() {
    shown = useWeekGoal(coachOf(history, { owner: "person" }), store);
    return null;
  }
  render(<Probe />);
  equal(shown, accurate);
});

const verse = { pack: "bsb", book: "acts", chapter: 13, verse: 33 };
const words: Drill = {
  kind: "words",
  request: { kind: "words", pack: "bsb", book: "acts", chapter: 13 },
  items: [1, 2, 3].map((verse) => ({
    ...{ pack: "bsb", book: "acts", chapter: 13, verse },
    word: "vanquished",
    phrase: { text: "having vanquished seven", start: 4, mark: [7, 17] },
    before: { speed: 250, misses: 2 },
  })),
};
const clean: Drill = {
  ...verse,
  kind: "clean",
  request: { kind: "clean" },
  text: "A line.",
  before: { speed: 400, misses: 5 },
  finishedAt: now,
  mostMisses: 1,
};
const fast: Drill = {
  ...verse,
  kind: "fast",
  request: { kind: "fast" },
  text: "A line.",
  before: { speed: 356, misses: 0 },
  finishedAt: now,
  leastSpeed: 79 * 5,
};

test("ISC-198: every drill states its pass mark and what it is set against, with a button to it", () => {
  const { container } = render(
    <TestProviders>
      <Drills drills={[words, clean, fast]} />
    </TestProviders>,
  );
  const items = [...container.querySelectorAll("[data-gt=drill]")];
  deepEqual(
    items.map((li) => [
      li.querySelector("h4")!.textContent,
      li.querySelector("p")!.textContent,
      li.querySelector("a")!.getAttribute("href"),
    ]),
    [
      [
        "3 words from Acts 13",
        "Pass: each word clean 3 times in a row.",
        drillPath(words.request),
      ],
      [
        "Acts 13:33, clean",
        "You missed 5 keys. Pass: 1 miss at most.",
        drillPath({ kind: "clean" }),
      ],
      [
        "Acts 13:33, faster",
        "You typed it at 71.2 words a minute. Pass: 79 words a minute.",
        drillPath({ kind: "fast" }),
      ],
    ],
  );
});

const drilled = (
  word: string | null,
  rest: Partial<DrilledThing>,
  { finished = true, passed = true, kind = "words" } = {},
): DrilledThing => {
  const item = {
    ...verse,
    word,
    before: { speed: 255, misses: 2 },
    drilled: { speed: 400, misses: 0 },
    passed,
  };
  const request =
    kind === "clean" ? ({ kind } as const) : ({ ...words.request } as const);
  const result: DrillResult = {
    ...{ id: `${word}`, at: now - 2 * day, request, finished, passed },
    items: [item],
  };
  return { result, item, times: 0, since: null, change: null, ...rest };
};

test("ISC-200: each drilled thing says when, whether it passed, and how it has gone in Read since", () => {
  const { container } = render(
    <Drilled
      today={now}
      things={[
        drilled("vanquished", {
          times: 3,
          since: { speed: 390, misses: 1 / 3 },
        }),
        drilled("fulfilled", {}, { passed: false }),
        drilled("entirety", {}, { passed: false, finished: false }),
        drilled(
          null,
          { times: 1, since: { speed: 300, misses: 4 } },
          { kind: "clean" },
        ),
      ]}
    />,
  );
  const items = [...container.querySelectorAll("[data-gt=drilled-item]")];
  deepEqual(
    items.map((li) => li.querySelector("h4")!.textContent),
    ["“vanquished”", "“fulfilled”", "“entirety”", "Acts 13:33"],
  );
  const since = items.map(
    (li) => li.querySelector("[data-gt=in-read-since]")!.textContent,
  );
  deepEqual(since, [
    "51.0 a minute before, 78.0 in Read since, typed 3 times. Misses each time: 2 before, 0.3 since.",
    "51.0 a minute before. It has not come up in Read since.",
    "51.0 a minute before. It has not come up in Read since.",
    "2 misses before, 4 in Read since, typed 1 time.",
  ]);
  isTrue(items[0].textContent!.includes("Passed, drilled Dec 28"));
  isTrue(items[1].textContent!.includes("Not passed that time"));
  isTrue(items[2].textContent!.includes("Left before it passed"));
  // The numbers are there, and nothing says that it got better or worse until there is enough typing to tell.
  deepEqual(
    items.map((li) => li.querySelector("[data-way]")?.textContent ?? null),
    ["too little typing to tell", null, null, "too little typing to tell"],
  );
  deepEqual(
    items.map((li) => li.querySelector("[data-sym]")!.getAttribute("data-sym")),
    ["tick", "ring", "ring", "tick"],
  );
});

test("ISC-200: better or worse is said only where the change is beyond the person's own swing", () => {
  const faster = { speed: 390, misses: 0 };
  const clean = { kind: "clean" } as const;
  const { container } = render(
    <Drilled
      today={now}
      things={[
        drilled("up", {
          ...{ times: 40, since: faster },
          change: { speed: "up", misses: "same" },
        }),
        drilled("down", {
          ...{ times: 40, since: { speed: 200, misses: 2 } },
          change: { speed: "down", misses: "same" },
        }),
        // The number is higher, and by no more than it swings.
        drilled("same", {
          ...{ times: 40, since: faster },
          change: { speed: "same", misses: "down" },
        }),
        // Too small a change for the page's own numbers to show.
        drilled("small", {
          ...{ times: 9000, since: { speed: 255.1, misses: 2 } },
          change: { speed: "up", misses: "same" },
        }),
        drilled(
          null,
          {
            ...{ times: 9, since: faster },
            change: { speed: "same", misses: "down" },
          },
          clean,
        ),
      ]}
    />,
  );
  const ways = [...container.querySelectorAll("[data-way]")];
  deepEqual(
    ways.map((way) => [way.getAttribute("data-way"), way.textContent]),
    [
      ["up", "faster in Read"],
      ["down", "slower in Read"],
      ["same", "no clear change in Read"],
      ["same", "no clear change in Read"],
      ["up", "fewer misses in Read"],
    ],
  );
});

test("the latest five drilled things are in view and the rest one press away", () => {
  const things = Array.from({ length: 7 }, (_, i) => drilled(`word${i}`, {}));
  const { container } = render(<Drilled today={now} things={things} />);
  equal(container.querySelectorAll("details li").length, 2);
  equal(container.querySelectorAll("[data-gt=drilled-item]").length, 7);
  equal(container.querySelector("summary")!.textContent, "2 more");
});

test("ISC-199: the row reads the drills of the page's owner and nobody else's", async () => {
  const store = createDrillStore(null);
  const asked: (string | null)[] = [];
  const { load } = store;
  store.load = (owner) => {
    asked.push(owner);
    return load(owner);
  };
  render(
    <TestProviders>
      <DrillList coach={coachOf(history, { owner: "person" })} store={store} />
    </TestProviders>,
  );
  await act(async () => {});
  deepEqual(asked, ["person"]);
});

test("ISC-192: with no keystrokes here the drills say so, with the way to them", () => {
  const { container } = render(
    <TestProviders>
      <DrillList coach={coachOf(typedVerses(120, 0))} />
    </TestProviders>,
  );
  isTrue(
    part(container, "no-keystrokes")!.textContent!.startsWith(
      "This browser holds no keystrokes",
    ),
  );
});

test("the open row has the goal and the drills, and waits without a number until the verses are here", () => {
  const row = (view = {}) =>
    render(
      <TestProviders>
        <RowWays
          coach={coachOf(history, view)}
          open={true}
          onToggle={() => {}}
        />
      </TestProviders>,
    ).container.querySelector<HTMLElement>("details > div")!;
  const waiting = row({ pending: true, complete: false });
  equal(waiting.textContent, "Reading your verses.");
  const open = row();
  isNotNull(part(open, "week-goal"));
  isNotNull(part(open, "drill-list"));
});

test("ISC-184: the closed line of Ways to improve counts the drills that are in the row", async () => {
  const counts: number[] = [];
  for (const [count, records] of [
    [0, 0],
    [1, 1],
    [12, 12],
    [120, 120],
    [120, 0],
  ]) {
    const coach = coachOf(await typedHistory(count, { withRecords: records }));
    const draw = (open: boolean) =>
      render(
        <TestProviders>
          <RowWays coach={coach} open={open} onToggle={() => {}} />
        </TestProviders>,
      ).container;
    const line = draw(false).querySelector("summary > span")!.textContent;
    cleanup();
    const drills = draw(true).querySelectorAll("[data-gt=drill]").length;
    cleanup();
    counts.push(drills);
    equal(
      line,
      drills === 0
        ? "A goal and two ways to type the next chapter"
        : `A goal, two ways to type the next chapter, ${drills} drill${drills === 1 ? "" : "s"}`,
    );
  }
  isTrue(counts.includes(0) && counts.includes(2) && counts.includes(3));
});

test("until the verses are read the closed line of Ways to improve counts nothing", async () => {
  const coach = coachOf(await typedHistory(12), { pending: true });
  const { container } = render(
    <TestProviders>
      <RowWays coach={coach} open={false} onToggle={() => {}} />
    </TestProviders>,
  );
  equal(
    container.querySelector("summary > span")!.textContent,
    "Reading your verses",
  );
});
