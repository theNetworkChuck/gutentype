import { registerHooks } from "node:module";
import { afterEach, mock, test } from "node:test";
import { type History, keptStore } from "@gutentype/engine";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { deepEqual, equal, isFalse, isTrue } from "rich-assert";
import { TestProviders } from "../providers.test-helper.tsx";
import { type Coach } from "./coach.ts";
import {
  now,
  trueBests,
  trueChapters,
  trueDoing,
  trueNewBests,
  trueRolling,
  trueStretch,
  trueTrend,
  typedHistory,
} from "./coach-truth.test-helper.ts";
import {
  chapterText,
  dayText,
  percentText,
  plural,
  speedText,
} from "./format.ts";

/*
 * The note and the first two rows ask the engine for the right thing and put each answer in its place. In this file
 * alone they get their numbers from `coach-engine.test-helper.ts`, whatever the engine itself would say.
 */

const wired = /\/learn\/(CoachNote|RowDoing|RowImproving|coach-numbers)\.tsx?$/;
registerHooks({
  resolve: (specifier, context, next) =>
    specifier === "@gutentype/engine" && wired.test(context.parentURL ?? "")
      ? {
          url: new URL("./coach-engine.test-helper.ts", import.meta.url).href,
          shortCircuit: true,
        }
      : next(specifier, context),
});
const { CoachNote } = await import("./CoachNote.tsx");
const { RowDoing } = await import("./RowDoing.tsx");
const { RowImproving } = await import("./RowImproving.tsx");

afterEach(() => {
  cleanup();
  mock.restoreAll();
});

const row = { pack: "bsb", book: "acts", chapter: 13, verse: 1 };

const coachOf = (history: History): Coach =>
  ({
    records: [],
    view: {
      history,
      rows: [{ ...row, ts: now, speed: 450, accuracy: 0.97 }],
      owner: "made-up-1",
      pending: false,
      complete: true,
      failed: false,
    },
    today: now,
    score: { state: "pending" },
  }) as Partial<Coach> as Coach;

const textsIn = (container: ParentNode, selector: string) =>
  [...container.querySelectorAll(selector)].map((e) => e.textContent!);

function noteOf(history: History): string {
  const { container } = render(
    <TestProviders>
      <CoachNote coach={coachOf(history)} />
    </TestProviders>,
  );
  return textsIn(container, '[data-gt="coach-note"]')[0];
}

test("ISC-184: the note speaks of the latest 100 verses, the verdict, today and this week's goal", async () => {
  const history = await typedHistory(530);
  const latest = trueStretch(history.typings.slice(-100));
  const all = trueStretch(history.typings);
  // Else the note could speak of all the verses and nothing would show it.
  isFalse(speedText(latest.speed) === speedText(all.speed));
  equal(
    noteOf(history),
    `You type ${speedText(latest.speed)} words a minute with ${percentText(latest.accuracy)} of keys right, ` +
      `from your latest 100 verses. That is flat since ${dayText(all.from, now)}. ` +
      "Today was as fast as usual, with the usual misses. " +
      "This week, do one thing: finish 2 chapters at 98.5% right or better. " +
      "This week’s one chapter made it.",
  );
});

test("ISC-184: a goal kept for this week by this owner is the one the note says", async () => {
  const kept = {
    week: "2026-12-28",
    mark: { lever: "speed", at: 485, above: false },
    chapters: 1,
  } as const;
  mock.method(keptStore, "goal", (owner: string | null, week: string) =>
    owner === "made-up-1" && week === kept.week ? kept : null,
  );
  const note = noteOf(await typedHistory(99));
  isTrue(
    note.includes("finish one chapter at 97 words a minute or faster."),
    note,
  );
});

test("ISC-185: How you're doing says today when closed, and sets the three side by side when open", async () => {
  const history = await typedHistory(530);
  const { today, week, usual } = trueDoing(history);
  const { container } = render(
    <RowDoing coach={coachOf(history)} open={true} onToggle={() => {}} />,
  );
  const [line] = textsIn(container, "summary");
  isTrue(
    line.includes(
      `Today: ${speedText(today.speed)} a minute, ${percentText(today.accuracy)} right`,
    ),
    line,
  );
  deepEqual(textsIn(container, '[data-gt="doing"] thead th'), [
    `Today${plural(today.verses, "verse")}`,
    `Last 7 days${plural(week.verses, "verse")}`,
    `Your usual${plural(usual.verses, "verse")} before today`,
  ]);
  const three = [today, week, usual];
  deepEqual(textsIn(container, '[data-gt="doing"] td > b'), [
    ...three.map(({ speed }) => speedText(speed)),
    ...three.map(({ accuracy }) => percentText(accuracy)),
  ]);
});

test("ISC-186: How you're improving gives the verdict when closed, and the chart and the bests when open", async () => {
  const history = await typedHistory(530);
  const draw = (open: boolean) =>
    render(
      <RowImproving coach={coachOf(history)} open={open} onToggle={() => {}} />,
    ).container;
  const closed = draw(false);
  isTrue(textsIn(closed, "summary")[0].includes("Flat, over 530 verses"));
  deepEqual(textsIn(closed, '[data-gt="history-chart"]'), []);
  cleanup();

  const container = draw(true);
  const latest = trueTrend(history).now;
  const [verdict] = textsIn(container, '[data-gt="verdict"]');
  isTrue(
    verdict.includes(
      `Your latest 100 verses ran at ${speedText(latest.speed)} words a minute with ${percentText(latest.accuracy)}`,
    ),
    verdict,
  );

  // Each line is named with the average it ends on.
  const [chart] = textsIn(container, '[data-gt="history-chart"]');
  for (const size of [10, 100]) {
    const { speed, accuracy } = trueRolling(history, size).at(-1)!;
    isTrue(chart.includes(`last ${size} ${speedText(speed)}`), chart);
    isTrue(chart.includes(`last ${size} ${percentText(accuracy)}`), chart);
  }
  deepEqual(
    [...container.querySelectorAll<SVGElement>("[data-best]")].map((e) =>
      Number(e.dataset.best),
    ),
    trueNewBests(history),
  );

  const { verse, ten, hundred, chapter, clean } = trueBests(history);
  deepEqual(
    [...container.querySelectorAll('[data-gt="bests"] dd')].map(
      (e) => e.firstChild!.textContent,
    ),
    [
      ...[verse, ten!, hundred!, chapter!].map(({ speed }) => speedText(speed)),
      String(clean.verses),
    ],
  );
});

test("ISC-187: the chapters in How you're improving are the finished ones the engine names, newest first", async () => {
  const history = await typedHistory(530);
  const { container } = render(
    <RowImproving coach={coachOf(history)} open={true} onToggle={() => {}} />,
  );
  fireEvent.click(container.querySelector('[data-gt="chapters"] summary')!);
  deepEqual(
    textsIn(container, '[data-gt="chapters"] tbody th'),
    trueChapters(history).map(chapterText).reverse(),
  );
});
