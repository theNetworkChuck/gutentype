import { afterEach, test } from "node:test";
import {
  bests,
  type History,
  newBests,
  rolling,
  trend,
} from "@gutentype/engine";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { type ReactNode } from "react";
import {
  deepEqual,
  equal,
  isFalse,
  isNotNull,
  isNull,
  isTrue,
} from "rich-assert";
import { Bests } from "./Bests.tsx";
import { dayStarts, scaleOf } from "./chart-scale.ts";
import { type Coach } from "./coach.ts";
import {
  now,
  trueBests,
  trueNewBests,
  trueRolling,
  trueTrend,
  typedHistory,
} from "./coach-truth.test-helper.ts";
import { dayText, percentText, speedText, verseText, wpmOf } from "./format.ts";
import { HistoryChart } from "./HistoryChart.tsx";
import { RowImproving, Verdict, VerdictLine } from "./RowImproving.tsx";

afterEach(cleanup);

function verdictOf(history: History, trend = trueTrend(history)) {
  const { container } = render(
    <>
      <Verdict trend={trend} history={history} today={now} />
      <VerdictLine trend={trend} />
    </>,
  );
  const [word, said, rests] = [
    ...container.querySelectorAll('[data-gt="verdict"] p'),
  ];
  // The verdict is a word and a shape, in the closed row as well.
  equal(container.querySelectorAll("[aria-hidden=true]").length, 2);
  return {
    word: word.textContent,
    said: said.textContent!,
    rests: rests.textContent!,
    line: container.lastElementChild!.textContent!,
  };
}

test("ISC-182: a verdict in words from the first verse, and what it rests on", async () => {
  const lines = [];
  for (const count of [1, 12, 99, 530]) {
    const history = await typedHistory(count);
    const { word, said, rests, line } = verdictOf(history);
    lines.push(line);
    isTrue(said.includes("words a minute with"));
    if (count === 1) {
      equal(word, "Started");
      equal(rests, "Rests on 1 verse, Acts 13:1.");
    } else {
      isTrue(
        rests.startsWith(
          `Rests on ${count} verses over ${{ 12: "1 day", 99: "4 days", 530: "18 days" }[count]}, since `,
        ),
        rests,
      );
      isTrue(
        /a change under \d+ words? a minute would not show yet\./.test(rests),
      );
    }
    isFalse(/too early|at 200|enough/i.test(said + rests));
    cleanup();
  }
  equal(lines[0], "Started, from 1 verse");
  isTrue(lines[3].endsWith(", over 530 verses"));
});

test("ISC-183: the verdict gives both pairs of numbers and how small a change would not show", async () => {
  const history = await typedHistory(530);
  const trend = trueTrend(history);
  const { now: latest, before, speed } = trend.compared!;
  const { word, said, rests } = verdictOf(history);
  equal(word, "Flat");
  equal(
    said,
    `Your latest 100 verses ran at ${speedText(latest.speed)} words a minute with ${percentText(latest.accuracy)} of keys right. ` +
      `The 430 before: ${speedText(before.speed)} words a minute and ${percentText(before.accuracy)} of keys right.`,
  );
  isTrue(
    rests.includes(
      `a change under ${Math.ceil(speed.least / 5)} words a minute`,
    ),
  );
});

test("two verses: one against the one before, with no swing to speak of", async () => {
  const { said, rests } = verdictOf(await typedHistory(2));
  isTrue(said.startsWith("Your latest verse ran at"));
  isTrue(said.includes("The one before: "));
  isFalse(rests.includes("a change under"));
});

test("ISC-181: the verdict says how many verses have no keystrokes here", async () => {
  const said = async (count: number, withRecords: number) => {
    const { rests } = verdictOf(await typedHistory(count, { withRecords }));
    cleanup();
    return rests.includes("no keystrokes")
      ? rests.slice(rests.indexOf("This browser"))
      : null;
  };
  equal(
    await said(530, 87),
    "This browser has no keystrokes for 443 of them, so they count as typed on a keyboard.",
  );
  equal(
    await said(12, 0),
    "This browser has no keystrokes for them, so they count as typed on a keyboard.",
  );
  equal(
    await said(1, 0),
    "This browser has no keystrokes for it, so it counts as typed on a keyboard.",
  );
  equal(await said(530, 530), null);
});

function chartOf(history: History) {
  const { container } = render(
    <HistoryChart
      history={history}
      tens={trueRolling(history, 10)}
      hundreds={trueRolling(history, 100)}
      marks={trueNewBests(history)}
      best={trueBests(history).verse}
      today={now}
    />,
  );
  const plot = (kind: string) =>
    container.querySelector(`[data-plot="${kind}"]`)!;
  return {
    chart: container.querySelector<HTMLElement>('[data-gt="history-chart"]')!,
    plot,
    names: () =>
      [...container.querySelectorAll("p")]
        .slice(0, 2)
        .map(({ textContent }) => textContent!),
    /** How many marks a path of them holds. */
    drawn: (kind: string, what: string) =>
      plot(kind).querySelector(`[data-${what}]`)!.getAttribute("d")!.split("M")
        .length - 1,
    at: () => container.querySelector('[data-gt="history-at"]')!.textContent!,
    reading: () => container.querySelectorAll('[data-gt="reading-line"]'),
  };
}

test("ISC-186: one point a verse in both plots, two lines named in words, a mark at each new best", async () => {
  const history = await typedHistory(530);
  const { typings } = history;
  const { plot, names, drawn } = chartOf(history);
  const under = (kind: string) =>
    plot(kind).querySelector("[data-off]") == null ? 0 : drawn(kind, "off");
  for (const kind of ["speed", "accuracy"]) {
    equal(plot(kind).getAttribute("data-points"), "530");
    equal(drawn(kind, "dots") + under(kind), 530);
    isNotNull(plot(kind).querySelector('[data-line="10"]'));
    isNotNull(plot(kind).querySelector('[data-line="100"]'));
  }
  const [speed, right] = names();
  const ten = trueRolling(history, 10).at(-1)!;
  const hundred = trueRolling(history, 100).at(-1)!;
  for (const [name, text] of [
    [speed, speedText] as const,
    [right, percentText] as const,
  ]) {
    const of = name === speed ? "speed" : "accuracy";
    isTrue(name.includes("one verse"));
    isTrue(name.includes(`last 10 ${text(ten[of])}`), name);
    isTrue(name.includes(`last 100 ${text(hundred[of])}`), name);
  }
  // The two lines are drawn apart from each other, not only named apart.
  const classes = ["10", "100"].map((line) =>
    plot("speed").querySelector(`[data-line="${line}"]`)!.getAttribute("class"),
  );
  isTrue(classes[0] !== classes[1]);
  const marks = [...plot("speed").querySelectorAll("[data-best]")];
  deepEqual(
    marks.map((mark) => Number(mark.getAttribute("data-best"))),
    trueNewBests(history),
  );
  const fastest = Math.max(...typings.map((typing) => typing.speed));
  isTrue(plot("speed").textContent!.includes(`best ${speedText(fastest)}`));
  // The days along the bottom, the first of them the first day.
  const days = [...plot("accuracy").querySelectorAll("[data-day]")];
  isTrue(days.length >= 4);
  equal(days[0].textContent, dayText(typings[0].finishedAt, now));
});

test("ISC-186: the arrow keys move a reading line that says the verse, its date and its numbers", async () => {
  const history = await typedHistory(530);
  const { typings } = history;
  const { chart, at, reading } = chartOf(history);
  const said = (index: number) => {
    const typing = typings[index];
    return `${verseText(typing)}, ${dayText(typing.finishedAt, now)}. ${speedText(typing.speed)} words a minute, ${percentText(typing.accuracy)} right`;
  };
  const press = (key: string, more = {}) =>
    fireEvent.keyDown(chart, { key, ...more });
  equal(chart.tabIndex, 0);
  equal(at(), `Latest: ${said(529)}`);
  equal(reading().length, 0);
  press("ArrowLeft");
  equal(at(), said(528));
  equal(reading().length, 2, "one line through both plots");
  press("PageUp");
  equal(at(), said(518));
  press("Home");
  equal(at(), said(0));
  press("ArrowLeft");
  equal(at(), said(0));
  press("ArrowRight");
  equal(at(), said(1));
  isTrue(press("ArrowRight", { altKey: true }), "the browser keeps its own");
  equal(at(), said(1));
  press("End");
  equal(at(), said(529));
  isTrue(press("a"), "any other key is let through");
});

test("ISC-186: a verse far below the others is said in words and flattens nothing", async () => {
  const change = (typing: { speed: number; accuracy: number }, i: number) =>
    i === 200 ? { speed: 12, accuracy: 0.2 } : typing;
  const { names, drawn, plot } = chartOf(
    await typedHistory(530, { withRecords: 0, change }),
  );
  for (const [name, kind] of [
    [names()[0], "speed"],
    [names()[1], "accuracy"],
  ]) {
    const [, said, low] = /(\d+ verses?) under (\d+)%?, off the chart/.exec(
      name,
    )!;
    equal(
      said,
      `${drawn(kind, "off")} verse${drawn(kind, "off") === 1 ? "" : "s"}`,
    );
    isTrue(Number(low) > (kind === "speed" ? 30 : 70), name);
    equal(drawn(kind, "dots") + drawn(kind, "off"), 530);
    isNotNull(plot(kind));
  }
});

test("a first verse and a first sitting have a chart, and no line that says more than there is", async () => {
  const one = chartOf(await typedHistory(1));
  equal(one.drawn("speed", "dots"), 1);
  isFalse(one.names().join().includes("last"));
  isNull(one.plot("speed").querySelector("[data-line]"));
  isTrue(one.at().startsWith("Latest: Acts 13:1, "));
  cleanup();
  const twelve = chartOf(await typedHistory(12));
  equal(twelve.drawn("speed", "dots"), 12);
  isTrue(twelve.names()[0].includes("last 10 "));
  isTrue(twelve.names()[0].includes("last 12 "));
});

test("the scale holds every verse but the far ones, is never shorter than asked and has round numbers", () => {
  deepEqual(scaleOf([90], { least: 20 }), {
    low: 80,
    high: 100,
    ticks: [80, 85, 90, 95, 100],
  });
  deepEqual(scaleOf([100, 100, 100], { least: 5, most: 100 }), {
    low: 95,
    high: 100,
    ticks: [95, 96, 97, 98, 99, 100],
  });
  const { low, high, ticks } = scaleOf([3, 80, 85, 90, 95, 100, 105, 130], {
    least: 20,
  });
  isTrue(low > 3 && low <= 80);
  equal(high, 130);
  isTrue(ticks.length <= 6 && ticks.every((t) => t >= low && t <= high));
  equal(
    scaleOf([70, 80, 85, 90], { least: 20 }).low,
    70,
    "nothing far: all in",
  );
});

test("a day begins at midnight of the browser's own clock", () => {
  const at = (...time: [number, number, number, number]) =>
    new Date(2026, ...time).getTime();
  deepEqual(
    dayStarts([
      at(10, 1, 23, 59),
      at(10, 2, 0, 0), // The clocks went back the day before.
      at(10, 2, 23, 59),
      at(10, 5, 8, 0),
    ]),
    [0, 1, 3],
  );
});

test("ISC-186: five bests with their dates", async () => {
  const history = await typedHistory(530);
  const truth = trueBests(history);
  const { container } = render(
    <Bests bests={truth} verses={530} today={now} />,
  );
  const day = (typing: { finishedAt: number }) =>
    dayText(typing.finishedAt, now);
  deepEqual(
    [...container.querySelectorAll("dl > div")].map((e) => [
      e.querySelector("dt")!.textContent,
      e.querySelector("dd")!.firstChild!.textContent,
      e.querySelector("small")!.textContent,
    ]),
    [
      [
        "Fastest verse",
        speedText(truth.verse.speed),
        `${verseText(truth.verse)}, ${day(truth.verse)}`,
      ],
      [
        "Fastest 10 in a row",
        speedText(truth.ten!.speed),
        day(truth.ten!.last),
      ],
      [
        "Fastest 100 in a row",
        speedText(truth.hundred!.speed),
        day(truth.hundred!.last),
      ],
      [
        "Fastest chapter",
        speedText(truth.chapter!.speed),
        `${truth.chapter!.book === "acts" ? "Acts" : "John"} ${truth.chapter!.chapter}, ${day(truth.chapter!)}`,
      ],
      [
        "Verses with no miss",
        String(truth.clean.verses),
        `of 530, best run ${truth.clean.longest}, ${day(truth.clean.last!)}`,
      ],
    ],
  );
});

test("a best there has not been yet is left out", async () => {
  const { container } = render(
    <Bests bests={trueBests(await typedHistory(1))} verses={1} today={now} />,
  );
  deepEqual(
    [...container.querySelectorAll("dt")].map((e) => e.textContent),
    ["Fastest verse", "Verses with no miss"],
  );
});

test("the row shows what the engine gives it, and works the inside out only when it is open", async () => {
  const history = await typedHistory(99);
  const coach = {
    view: { history, pending: false },
    today: now,
  } as Partial<Coach> as Coach;
  const draw = (children: ReactNode) => {
    const { container } = render(children);
    const drawn = ["verdict", "history-chart", "bests"].map(
      (name) => container.querySelector(`[data-gt="${name}"]`)?.outerHTML,
    );
    cleanup();
    return drawn;
  };
  const row = (open: boolean) =>
    draw(<RowImproving coach={coach} open={open} onToggle={() => {}} />);
  deepEqual(row(false), [undefined, undefined, undefined]);
  const [found, best] = [trend(history), bests(history)];
  deepEqual(
    row(true),
    draw(
      <>
        {found && <Verdict trend={found} history={history} today={now} />}
        {best && (
          <>
            <HistoryChart
              history={history}
              tens={rolling(history, 10)}
              hundreds={rolling(history, 100)}
              marks={newBests(history)}
              best={best.verse}
              today={now}
            />
            <Bests bests={best} verses={99} today={now} />
          </>
        )}
      </>,
    ),
  );
});
