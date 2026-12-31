/*
 * ISC-195 ("Why it moved" score page: rule sentence, score-after-every-verse line with days,
 * standing against last day & range, biggest jumps explained, last 10 verses with pushed-out verse
 * and exact sum), ISC-196 ("likely a stop"), ISC-192 (no "sample", no made-up numbers),
 * ISC-209 (word + shape for every change/direction).
 */
import { readFile } from "node:fs/promises";
import { afterEach, mock, test } from "node:test";
import { fileURLToPath } from "node:url";
import { type ScoreView } from "@gutentype/challenge";
import { GutentypePaths, Pack } from "@gutentype/content";
import {
  type ScoreJump,
  type ScoreMove,
  scoreOf,
  type ScoreStanding,
  typeHistory,
  type Typing,
  verseNumbers,
} from "@gutentype/engine";
import { cleanup, fireEvent, render } from "@testing-library/react";
import less from "less";
import { equal, isFalse, isNotNull, isNull, isTrue } from "rich-assert";
import { TestProviders } from "../providers.test-helper.tsx";
import {
  ScorePage,
  ScorePageView,
  type ScorePageViewProps,
} from "./ScorePage.tsx";

afterEach(() => {
  cleanup();
  mock.restoreAll();
});

const TODAY = Date.UTC(2026, 11, 31, 18, 0, 0);

/** Build deterministic contract types (ScoreMove[], ScoreStanding, ScoreJump[]) from a seeded typist. */
function buildContractData(
  count: number,
  options?: {
    readonly slowAt?: number;
    readonly withoutRecordAt?: number;
  },
) {
  const verses = Array.from({ length: count }, (_, i) => ({
    pack: Pack.BSB.id,
    book: "acts",
    chapter: 1 + Math.floor(i / 40),
    verse: 1 + (i % 40),
    text: "In the beginning was the Word, and the Word was with God.",
  }));
  const records = typeHistory(verses, {
    seed: 195,
    until: TODAY,
    wpm: 90,
    swing: 10,
    missRate: 0.02,
    perDay: 20,
  });

  const typings: Typing[] = records.map((record, index) => {
    const nums = verseNumbers(record);
    const isSlow = options?.slowAt === index;
    const isRowOnly = options?.withoutRecordAt === index;
    return {
      pack: record.pack,
      book: record.book,
      chapter: record.chapter,
      verse: record.verse,
      index,
      finishedAt: record.finishedAt,
      touch: false,
      speed: isSlow ? 100 : nums.speed, // 20 wpm when slow
      accuracy: isSlow ? 0.94 : nums.accuracy,
      length: verses[index].text.length,
      missed: nums.missed,
      record: isRowOnly ? null : record,
    };
  });

  const moves: ScoreMove[] = [];
  for (let i = 0; i < typings.length; i++) {
    const window = typings.slice(Math.max(0, i - 99), i + 1);
    const meanSpeed =
      window.reduce((sum, t) => sum + t.speed, 0) / window.length;
    const meanAcc =
      window.reduce((sum, t) => sum + t.accuracy, 0) / window.length;
    const currentScore = scoreOf(meanSpeed, meanAcc);
    const prevScore = i > 0 ? moves[i - 1].score : currentScore;
    moves.push({
      typing: typings[i],
      score: currentScore,
      by: i > 0 ? currentScore - prevScore : 0,
      out: i >= 100 ? typings[i - 100] : null,
      likelyStop: options?.withoutRecordAt === i && options?.slowAt === i,
    });
  }

  const last = moves[moves.length - 1];
  const lastDay = new Date(last.typing.finishedAt).toDateString();
  const beforeDay = [...moves]
    .reverse()
    .find((m) => new Date(m.typing.finishedAt).toDateString() !== lastDay);
  const afterHundred = moves.length >= 100 ? moves.slice(99) : [];
  const standing: ScoreStanding = {
    score: last.score,
    verses: Math.min(moves.length, 100),
    before: beforeDay
      ? { score: beforeDay.score, finishedAt: beforeDay.typing.finishedAt }
      : null,
    range:
      afterHundred.length > 0
        ? {
            low: Math.min(...afterHundred.map((m) => m.score)),
            high: Math.max(...afterHundred.map((m) => m.score)),
          }
        : null,
  };

  const jumps: ScoreJump[] = [];
  if (options?.slowAt != null && options.slowAt < moves.length) {
    const move = moves[options.slowAt];
    const back =
      options.slowAt + 100 < moves.length ? moves[options.slowAt + 100] : null;
    jumps.push({ move, back });
  }

  const scoreView: ScoreView = {
    state: "ready",
    score: standing.score,
    rank: null,
    detail: {
      standing,
      toRank: Math.max(0, 25 - moves.length),
      notSaved: false,
    },
  };

  return { moves, standing, jumps, scoreView };
}

function renderView(props: ScorePageViewProps) {
  return render(
    <TestProviders path={GutentypePaths.learnScore}>
      <ScorePageView {...props} />
    </TestProviders>,
  );
}

test("ISC-195, ISC-192: pending and empty states show plain copy and never say sample", () => {
  const pending = renderView({
    score: { state: "pending" },
    moves: [],
    standing: null,
    jumps: [],
    withoutRecord: 0,
    pending: true,
    today: TODAY,
  });
  const status = pending.getByRole("status");
  equal(status.getAttribute("aria-busy"), "true");
  isFalse(/sample/i.test(pending.container.textContent!));
  cleanup();

  const empty = renderView({
    score: { state: "waiting", remaining: 25, touchOnly: false },
    moves: [],
    standing: null,
    jumps: [],
    withoutRecord: 0,
    pending: false,
    today: TODAY,
  });
  isTrue(
    empty.container.textContent!.includes(
      "average speed of your latest 100 verses typed on a keyboard, cut down",
    ),
  );
  isTrue(empty.container.textContent!.includes("Nothing to show yet."));
  isFalse(/sample/i.test(empty.container.textContent!));
  equal(
    empty.getByRole("link", { name: "Back to Learn" }).getAttribute("href"),
    GutentypePaths.learn,
  );
});

test("ISC-195, ISC-182, ISC-209: single-verse history shows rule, dot chart, standing from 1 verse, and starts-at row with shape", () => {
  const { moves, standing, jumps, scoreView } = buildContractData(1);
  const view = renderView({
    score: scoreView,
    moves,
    standing,
    jumps,
    withoutRecord: 0,
    today: TODAY,
  });

  const text = view.container.textContent!;
  // "1" of the verses typed on a keyboard: there can be others, typed on a touch screen.
  isTrue(text.includes("You have 1, so nothing is pushed out yet."));
  isTrue(text.includes(`${standing.score}, from 1 verse.`));
  isTrue(text.includes("Your verses"));
  isFalse(text.includes("Your last ten verses"));
  // The band has the score and its label, and no link to the page it is on.
  equal(
    view.container
      .querySelector('[data-gt="score"]')!
      .textContent!.replace(/\s+/g, " ")
      .trim(),
    `${standing.score} Gutentype score`,
  );
  isNull(
    view.container.querySelector(`a[href="${GutentypePaths.learnScore}"]`),
  );
  isNull(view.container.querySelector('[data-gt="score-jumps"]'));
  isNotNull(view.container.querySelector('[data-gt="score-chart"] svg circle'));
  isTrue(
    view.container
      .querySelector('[data-gt="score-last-ten"]')!
      .textContent!.includes(`starts at ${standing.score}`),
  );
  isFalse(/sample/i.test(text));
});

test("ISC-195, ISC-196, ISC-192, ISC-209: full history renders line chart with days, jumps, last 10 exact sum, likely-a-stop, and keyboard readout", () => {
  const { moves, standing, jumps, scoreView } = buildContractData(120, {
    slowAt: 15,
    withoutRecordAt: 15,
  });
  // Also mark one of the last 10 verses as likelyStop to verify the table marker.
  const movesWithLastStop = moves.map((m, idx) =>
    idx === moves.length - 2 ? { ...m, likelyStop: true } : m,
  );

  const view = renderView({
    score: scoreView,
    moves: movesWithLastStop,
    standing,
    jumps,
    withoutRecord: 1,
    today: TODAY,
  });

  const text = view.container.textContent!;
  isFalse(/sample/i.test(text));
  isTrue(
    text.includes(
      "Your score is the average speed of your latest 100 verses typed on a keyboard, cut down for missed keys; each new one pushes out the oldest one.",
    ),
  );
  isFalse(text.includes("nothing is pushed out yet"));

  // Chart line and day labels along the bottom.
  const chart = view.container.querySelector<HTMLElement>(
    '[data-gt="score-chart"]',
  )!;
  const line = [...chart.querySelectorAll("svg path")]
    .map((el) => el.getAttribute("d")!)
    .find((d) => d.includes("L"))!;
  equal(line.match(/[ML]/g)!.length, moves.length, "every verse is drawn");
  isTrue(line.startsWith("M42.0 "), "from the first one, at the left edge");
  const svgTexts = [...chart.querySelectorAll("svg text")].map(
    (el) => el.textContent!,
  );
  isTrue(svgTexts.some((label) => /Dec \d+/.test(label)));

  // Keyboard navigation updates the live readout.
  const liveAt = view.container.querySelector('[data-gt="score-at"]')!;
  isTrue(liveAt.textContent!.startsWith("Latest:"));
  fireEvent.keyDown(chart, { key: "Home" });
  isFalse(liveAt.textContent!.startsWith("Latest:"));
  isTrue(liveAt.textContent!.includes("Acts 1:1"));
  fireEvent.keyDown(chart, { key: "ArrowRight" });
  isTrue(liveAt.textContent!.includes("Acts 1:2"));
  fireEvent.keyDown(chart, { key: "End" });
  isTrue(liveAt.textContent!.includes(`Score ${standing.score}`));

  // Standing against last day and range.
  const standingEl = view.container.querySelector(
    '[data-gt="score-standing"]',
  )!;
  isTrue(standingEl.textContent!.includes(`${standing.score} now`));
  isTrue(standingEl.textContent!.includes(`${standing.before!.score} on`));
  isTrue(
    standingEl.textContent!.includes(
      `between ${standing.range!.low} and ${standing.range!.high}`,
    ),
  );

  // Without-record note.
  const withoutEl = view.container.querySelector(
    '[data-gt="score-without-record"]',
  )!;
  isTrue(withoutEl.textContent!.includes("Includes 1 verse"));

  // Biggest jumps explained: verse, speed/acc, points off, day they came back, likely a stop.
  const jumpsEl = view.container.querySelector('[data-gt="score-jumps"]')!;
  isTrue(jumpsEl.textContent!.includes("Acts 1:16"));
  // The list holds drops only, so its words never offer it as the biggest moves of all.
  isTrue(jumpsEl.textContent!.includes("Your low verses"));
  isTrue(jumpsEl.textContent!.includes("furthest below your score"));
  isTrue(
    jumpsEl.textContent!.includes("raised your score are not in this list"),
  );
  isFalse(/most|biggest/i.test(jumpsEl.textContent!));
  isTrue(jumpsEl.textContent!.includes("20.0 words a minute"));
  isTrue(jumpsEl.textContent!.includes("likely a stop"));
  isTrue(jumpsEl.textContent!.includes("when it left on"));

  // Last 10 verses table: 10 rows, pushed-out verse, likely a stop, and exact sum.
  const rows = view.container.querySelectorAll(
    '[data-gt="score-last-ten"] tbody tr',
  );
  equal(rows.length, 10);
  isNotNull(
    view.container.querySelector(
      '[data-gt="score-last-ten"] [data-gt="likely-stop"]',
    ),
  );
  const lastTen = movesWithLastStop.slice(-10);
  const sumOfTen = lastTen.reduce((acc, m) => acc + m.by, 0);
  const beforeTenScore = movesWithLastStop[movesWithLastStop.length - 11].score;
  const nowScore = movesWithLastStop[movesWithLastStop.length - 1].score;
  equal(sumOfTen, nowScore - beforeTenScore);
  const sumLine = view.container.querySelector('[data-gt="score-ten-sum"]')!;
  isTrue(sumLine.textContent!.includes(`${beforeTenScore} to ${nowScore}`));

  // ISC-209: every WayMark has a shape and non-empty words.
  const wayMarks = [
    ...view.container.querySelectorAll<HTMLElement>("[data-way]"),
  ];
  isTrue(wayMarks.length > 0);
  for (const mark of wayMarks) {
    isTrue(mark.textContent!.trim().length > 0);
    isNotNull(mark.querySelector(".gt-sym, span[aria-hidden='true']"));
  }
});

test("ISC-195: ScorePage mounts cleanly with useHistory and useScore", () => {
  const view = render(
    <TestProviders path={GutentypePaths.learnScore}>
      <ScorePage />
    </TestProviders>,
  );
  isNotNull(view.container.querySelector('[data-gt="learn-score"]'));
  equal(
    view.getByRole("link", { name: "Back to Learn" }).getAttribute("href"),
    GutentypePaths.learn,
  );
});

test("ISC-195, ISC-209: the chart is drawn at the width of the page, so nothing on it shrinks or overlaps on a phone", () => {
  const { moves, standing, scoreView } = buildContractData(120);
  // Verses side by side, whose squares would lie on each other.
  const jumps = [4, 5, 6, 7, 8].map((index) => ({
    move: moves[index],
    back: moves[index + 100],
  }));
  const draw = (width: number) => {
    mock.getter(Element.prototype, "clientWidth", () => width);
    const { container } = renderView({
      score: scoreView,
      moves,
      standing,
      jumps,
      withoutRecord: 0,
      today: TODAY,
    });
    const svg = container.querySelector('[data-gt="score-chart"] svg')!;
    equal(svg.getAttribute("viewBox"), `0 0 ${width} 260`);
    const number = (el: Element, name: string) => Number(el.getAttribute(name));
    const days = [...svg.querySelectorAll("text")]
      .filter((el) => /^[A-Z]/.test(el.textContent!))
      .map((el) => {
        const from = number(el, "x");
        return { from, to: from + el.textContent!.length * 7.8 };
      });
    isTrue(days.length > 0);
    days.forEach(({ from, to }, i) => {
      isTrue(from >= 0 && to <= width);
      isTrue(i === 0 || from > days[i - 1].to);
    });
    const squares = [...svg.querySelectorAll("rect")].map((el) => ({
      x: number(el, "x"),
      y: number(el, "y"),
    }));
    squares.forEach(({ x, y }, i) => {
      isTrue(x >= 42 && x + 18 <= width && y >= 0 && y + 18 <= 260 - 26);
      for (const other of squares.slice(0, i)) {
        isTrue(Math.abs(other.x - x) >= 18 || Math.abs(other.y - y) >= 18);
      }
    });
    cleanup();
    mock.restoreAll();
    return squares.length;
  };
  equal(draw(358), 5, "a phone numbers the verses that came in");
  equal(draw(1064), 10, "a wide page numbers the ones that left too");
});

test("ISC-195: on a phone a verse of the last ten has one rule under it, and none under its parts", async () => {
  const file = fileURLToPath(
    new URL("./ScorePage.module.less", import.meta.url),
  );
  const { css } = await less.render(await readFile(file, "utf8"), {
    filename: file,
  });
  // The phone's rules, as the browser would weigh them there against the wide table's.
  const style = document.createElement("style");
  style.textContent = css.replace(
    /@media \(max-width: 760px\) \{((?:[^{}]*\{[^{}]*\})*)\s*\}/g,
    "$1",
  );
  document.head.append(style);
  const table = document.createElement("table");
  table.className = "tb";
  table.innerHTML =
    "<tbody><tr><th>Acts 13:3</th><td>87.1</td><td></td><td>down 50</td></tr></tbody>";
  document.body.append(table);
  try {
    for (const cell of table.querySelectorAll("th, td")) {
      const {
        paddingTop,
        paddingBottom,
        borderBottomWidth,
        borderBottomStyle,
      } = getComputedStyle(cell);
      equal(paddingTop, "0px");
      equal(paddingBottom, "0px");
      isTrue(borderBottomStyle !== "dashed" || borderBottomWidth === "0px");
    }
  } finally {
    table.remove();
    style.remove();
  }
});
