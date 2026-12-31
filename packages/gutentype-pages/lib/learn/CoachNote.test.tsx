import { afterEach, mock, test } from "node:test";
import { Pack } from "@gutentype/content";
import {
  doing,
  type GoalProgress,
  goalProgress,
  type History,
  keptStore,
  scoreWindow,
  stretch,
  trend,
  type WeekGoal,
  weekGoal,
  weekOf,
} from "@gutentype/engine";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { deepEqual, equal, isFalse, isNotNull, isTrue } from "rich-assert";
import { TestProviders } from "../providers.test-helper.tsx";
import { type Coach } from "./coach.ts";
import {
  now,
  trueDoing,
  trueStretch,
  trueTrend,
  typedHistory,
} from "./coach-truth.test-helper.ts";
import { markText, nextThatCounts, nothingYet } from "./coach-words.ts";
import {
  CoachNote,
  NextChapter,
  NoteText,
  type NoteTextProps,
} from "./CoachNote.tsx";
import { dayText, percentText, speedText } from "./format.ts";
import { WeekGoal as WeekGoalPart } from "./WeekGoal.tsx";

afterEach(() => {
  cleanup();
  mock.restoreAll();
});

const goal: WeekGoal = {
  week: weekOf(now),
  mark: { lever: "accuracy", at: 0.98, above: false },
  chapters: 2,
};
const untried: GoalProgress = {
  week: [],
  met: 0,
  done: false,
  ever: [],
  finished: 0,
};

const numbersOf = (history: History, today = now): NoteTextProps => ({
  latest: trueStretch(history.typings.slice(-scoreWindow)),
  trend: trueTrend(history),
  doing: trueDoing(history, today),
  goal,
  progress: untried,
  next: null,
  today,
});
const textOf = (props: NoteTextProps) =>
  render(<NoteText {...props} />).container.textContent!;

test("ISC-184: the note is speed and accuracy now, the verdict, today and one thing to do", async () => {
  const history = await typedHistory(530);
  const latest = trueStretch(history.typings.slice(-100));
  equal(
    textOf(numbersOf(history)),
    `You type ${speedText(latest.speed)} words a minute with ${percentText(latest.accuracy)} of keys right, ` +
      `from your latest 100 verses. That is flat since ${dayText(history.typings[0].finishedAt, now)}. ` +
      "Today was as fast as usual, with the usual misses. " +
      "This week, do one thing: finish 2 chapters at 98% right or better.",
  );
});

test("ISC-182: from the first verse on, the note says a speed, an accuracy and how much they rest on", async () => {
  for (const count of [1, 12, 99, 530]) {
    const history = await typedHistory(count);
    const latest = trueStretch(history.typings.slice(-100));
    const text = textOf(numbersOf(history));
    isTrue(text.includes(`${speedText(latest.speed)} words a minute`));
    isTrue(text.includes(`${percentText(latest.accuracy)} of keys right`));
    isTrue(
      text.includes(
        {
          1: "One verse in",
          12: "from your 12 verses. That is flat so far.",
          99: "from your 99 verses. That is",
          530: "from your latest 100 verses",
        }[count]!,
      ),
      text,
    );
    isFalse(/too early|at 200|enough/i.test(text));
    cleanup();
  }
});

test("each verdict is said in the note", async () => {
  const props = numbersOf(await typedHistory(530));
  const first = dayText(props.trend.all.from, now);
  for (const [status, said] of [
    ["better", "That is better"],
    ["slipping", "That is slipping"],
    ["faster-more-misses", "Faster, with more misses"],
    ["slower-fewer-misses", "Slower, with fewer misses"],
  ] as const) {
    const text = textOf({ ...props, trend: { ...props.trend, status } });
    isTrue(text.includes(`${said} since ${first}.`), text);
    cleanup();
  }
});

test("a day without typing: the note names the day it speaks of", async () => {
  const history = await typedHistory(530);
  const later = now + 2 * 86_400_000;
  const text = textOf(numbersOf(history, later));
  isTrue(text.includes("The last day you typed, Dec 30, 2026, was"), text);
  isFalse(text.includes("Today"));
});

test("the note says how the week's goal goes, and scolds nobody", async () => {
  const history = await typedHistory(530);
  const numbers = numbersOf(history);
  const [chapter] = [
    {
      ...{ pack: "bsb", book: "acts", chapter: 13 },
      ...{ typings: history.typings.slice(-52), finishedAt: now, end: 529 },
      ...{ speed: 450, accuracy: 0.97, missed: 100 },
    },
  ];
  const after = (mets: readonly boolean[], chapters: 1 | 2 = 2) => {
    const met = mets.filter(Boolean).length;
    const text = textOf({
      ...numbers,
      goal: { ...goal, chapters },
      progress: {
        ...untried,
        week: mets.map((met) => ({ chapter, met })),
        met,
        done: met >= chapters,
      },
    });
    cleanup();
    return text.slice(text.indexOf("This week"));
  };
  const todo =
    "This week, do one thing: finish 2 chapters at 98% right or better.";
  equal(after([false]), `${todo} This week’s one chapter has not made it yet.`);
  equal(after([true]), `${todo} This week’s one chapter made it.`);
  equal(after([false, false]), `${todo} None of this week’s 2 made it yet.`);
  equal(
    after([true, false, false]),
    `${todo} 1 of this week’s 3 made it so far.`,
  );
  equal(
    after([true, true]),
    "This week’s goal is met: 2 chapters at 98% right or better.",
  );
  equal(
    after([], 1),
    "This week, do one thing: finish one chapter at 98% right or better.",
  );
});

test("ISC-184, ISC-202: a goal of one chapter names the chapter that comes next", async () => {
  const props = numbersOf(await typedHistory(12));
  const next = {
    kind: "continue",
    book: Pack.BSB.book("acts")!,
    chapter: 14,
    verse: 1,
  } as const;
  const one: WeekGoal = { ...goal, chapters: 1 };
  const said = (more: Partial<NoteTextProps>) => {
    const text = textOf({ ...props, next, ...more });
    cleanup();
    return text.slice(text.indexOf("This week"));
  };
  equal(
    said({ goal: one }),
    "This week, do one thing: finish Acts 14 at 98% right or better.",
  );
  // Two chapters are not the next one, and a goal that is met was met by another.
  equal(
    said({}),
    "This week, do one thing: finish 2 chapters at 98% right or better.",
  );
  equal(
    said({ goal: one, progress: { ...untried, met: 1, done: true } }),
    "This week’s goal is met: one chapter at 98% right or better.",
  );
});

test("ISC-202: a chapter half typed before Monday is not named, because finishing it would not count", async () => {
  const monday = new Date(2026, 11, 28, 18).getTime();
  const sunday = monday - 86_400_000;
  const next = {
    kind: "continue",
    book: Pack.BSB.book("acts")!,
    chapter: 13,
    verse: 52,
  } as const;
  const one: WeekGoal = { ...goal, week: weekOf(monday), chapters: 1 };
  const verses = 52; // Of Acts 13.
  for (const [before, named] of [
    [0, true],
    [25, true],
    [26, false],
    [30, false],
  ] as const) {
    const soFar = await typedHistory(before, { until: sunday });
    const found = nextThatCounts(next, Pack.BSB, soFar, one);
    equal(found, named ? next : null, `${before} before Monday`);
    // The engine, once the rest is typed on Monday, says the same.
    if (before < 25) continue;
    const whole = await typedHistory(verses, {
      until: monday,
      lately: { verses: verses - before },
    });
    equal(goalProgress(whole, one).week.length, named ? 1 : 0);
  }
  // Typed again this week, those verses are of this week.
  const again = await typedHistory(30, { until: monday });
  equal(nextThatCounts(next, Pack.BSB, again, one), next);
});

test("ISC-202: the note and the goal say one chapter where the next one cannot count", async () => {
  const { readProgress } = await import("@gutentype/read");
  const sunday = new Date(2026, 11, 27, 18).getTime();
  const said = async (count: number) => {
    const history = await typedHistory(count, { until: sunday });
    const read = {
      rows: history.typings.map((typing) => ({
        ...typing,
        ts: typing.finishedAt,
      })),
      loading: false,
      failed: false,
    };
    const none = { ...read, rows: [] };
    mock.method(readProgress, "view", (pack: string) =>
      pack === "bsb" ? read : none,
    );
    mock.method(readProgress, "load", async () => {});
    const coach = {
      ...coachOf(history),
      lesson: { corpus: { pack: Pack.BSB } } as Coach["lesson"],
    };
    const { container } = render(
      <TestProviders>
        <CoachNote coach={coach} />
        <WeekGoalPart coach={coach} goal={{ ...goal, chapters: 1 }} />
      </TestProviders>,
    );
    const note = container.querySelector(
      '[data-gt="coach-note"]',
    )!.textContent!;
    const part = container.querySelector('[data-gt="week-goal"] p')!;
    const both = [note.slice(note.indexOf("finish ")), part.textContent];
    const button = container.querySelector("a.gt-btn")!.textContent;
    cleanup();
    mock.restoreAll();
    equal(button, "Type Acts 13 for accuracy");
    return both;
  };
  deepEqual(await said(20), [
    "finish Acts 13 at 98% right or better.",
    "Finish Acts 13 at 98% right or better.",
  ]);
  deepEqual(await said(40), [
    "finish one chapter at 98% right or better.",
    "Finish 1 chapter at 98% right or better.",
  ]);
});

test("a mark reads as it is judged", () => {
  equal(
    markText({ lever: "accuracy", at: 0.985, above: false }),
    "98.5% right or better",
  );
  equal(
    markText({ lever: "speed", at: 485, above: false }),
    "97 words a minute or faster",
  );
  equal(
    markText({ lever: "speed", at: 486.5, above: true }),
    "faster than 97.3 words a minute",
  );
});

test("one button starts the chapter that comes next, in the suggested way", () => {
  const start = mock.fn();
  const { getByRole } = render(
    <MemoryRouter>
      <NextChapter
        next={{
          kind: "continue",
          book: Pack.BSB.book("acts")!,
          chapter: 14,
          verse: 3,
        }}
        mark={{ lever: "speed", at: 486.5, above: true }}
        onStart={start}
      />
    </MemoryRouter>,
  );
  const button = getByRole("link", { name: "Type Acts 14 for speed" });
  equal(button.getAttribute("href"), "/read/acts/14?verse=3");
  fireEvent.click(button);
  equal(start.mock.callCount(), 1);
});

const coachOf = (history: History, view: Partial<Coach["view"]> = {}): Coach =>
  ({
    records: [],
    view: {
      history,
      rows: [],
      owner: null,
      pending: false,
      complete: true,
      failed: false,
      ...view,
    },
    today: now,
    score: { state: "pending" },
  }) as Partial<Coach> as Coach;

test("no number is there before the verses are, and none where there are none", async () => {
  const none = await typedHistory(0);
  const some = await typedHistory(12);
  equal(nothingYet(coachOf(some)), null);
  for (const [coach, said] of [
    [coachOf(some, { pending: true }), "Reading your verses."],
    [coachOf(none), "No verse typed in Read yet."],
    [
      coachOf({ ...none, leftOut: { touch: 3, refused: 0 } }),
      "Only verses typed on a keyboard count here.",
    ],
  ] as const) {
    isTrue(nothingYet(coach)!.startsWith(said));
    const { container } = render(
      <TestProviders>
        <CoachNote coach={coach} />
      </TestProviders>,
    );
    const note = container.querySelector('[data-gt="coach-note"]')!;
    isTrue(note.textContent!.startsWith(said));
    isFalse(/\d/.test(note.textContent!));
    // The score's place is there all the same, and the way on once the note is, which would move it.
    isNotNull(container.querySelector('.gt-front__go [data-gt="score"]'));
    equal(
      container.querySelectorAll("a.gt-btn").length,
      coach.view.pending ? 0 : 1,
    );
    cleanup();
  }
});

test("the note says what the engine gives it", async () => {
  const history = await typedHistory(530);
  const latest = stretch(history.typings.slice(-scoreWindow));
  const [verdict, day] = [trend(history), doing(history, now)];
  const thisWeek = weekGoal([], history.facts, now);
  const said =
    latest == null || verdict == null || day == null
      ? "Nothing to show yet."
      : textOf({
          latest,
          trend: verdict,
          doing: day,
          goal: thisWeek,
          progress: goalProgress(history, thisWeek),
          next: null,
          today: now,
        });
  cleanup();
  const { container } = render(
    <TestProviders>
      <CoachNote coach={coachOf(history)} />
    </TestProviders>,
  );
  const note = container.querySelector('[data-gt="coach-note"]')!;
  equal(note.textContent, said);
});

test("a pressed button leaves its mark for Read under the page's owner", async () => {
  const chosen = mock.method(keptStore, "chooseMark", () => {});
  const { readProgress } = await import("@gutentype/read");
  // One value each time it is asked, as the hook wants.
  const read = { rows: [], loading: false, failed: false };
  mock.method(readProgress, "view", () => read);
  mock.method(readProgress, "load", async () => {});
  const coach = coachOf(await typedHistory(12), { owner: "made-up-1" });
  const { container } = render(
    <TestProviders>
      <CoachNote coach={coach} />
    </TestProviders>,
  );
  const button = container.querySelector("a.gt-btn")!;
  equal(button.textContent, "Type John 1 for accuracy");
  fireEvent.click(button);
  deepEqual(chosen.mock.calls[0].arguments, [
    "made-up-1",
    { lever: "accuracy", at: 0.98, above: false },
  ]);
});
