import { afterEach, test } from "node:test";
import { loadBook, Pack } from "@gutentype/content";
import {
  type Doing,
  doing as doingNow,
  type History,
  historyOf,
  type HistoryOptions,
  type Pair,
  typeHistory,
  verseNumbers,
} from "@gutentype/engine";
import { cleanup, render } from "@testing-library/react";
import { deepEqual, equal, isNotNull, isTrue } from "rich-assert";
import { type Coach } from "./coach.ts";
import {
  now,
  trueDoing,
  trueStretch,
  typedHistory,
} from "./coach-truth.test-helper.ts";
import { oneDecimal, percentText, plural, speedText } from "./format.ts";
import { doingLine, DoingTable, RowDoing } from "./RowDoing.tsx";

afterEach(cleanup);

function show(doing: Doing, today = now) {
  const { container } = render(<DoingTable doing={doing} today={today} />);
  const rows = [...container.querySelectorAll("tbody tr")];
  return {
    said: container.querySelector('[data-gt="doing-said"]')!.textContent!,
    heads: [...container.querySelectorAll("thead th")].map((e) => [
      e.querySelector("b")!.textContent,
      e.lastChild!.textContent,
    ]),
    numbers: rows.map((row) =>
      [...row.querySelectorAll("td > b")].map((e) => e.textContent),
    ),
    ways: rows.map((row) =>
      [...row.querySelectorAll<HTMLElement>("td")].map((cell) => {
        const way = cell.querySelector<HTMLElement>("[data-way]");
        if (way == null) return null;
        isNotNull(way.querySelector("[aria-hidden=true]")); // The shape beside the word.
        return [way.dataset.way, way.textContent];
      }),
    ),
  };
}

/** Another speed and accuracy on the last day, on verses without a record. */
const lastDay = (count: number, by: (typing: Pair) => Pair) =>
  typedHistory(count, {
    withRecords: 0,
    change: (typing, i) => (i >= count - 30 ? by(typing) : typing),
  });

const parts = ({ typings }: History) => ({
  today: trueStretch(typings.slice(-30)),
  week: trueStretch(typings.slice(-210)),
  usual: trueStretch(typings.slice(0, -30)),
  beforeWeek: trueStretch(typings.slice(0, -210)),
});

test("ISC-185: today and the last 7 days beside the usual, with the verses behind each", async () => {
  const history = await typedHistory(530);
  const { today, week, usual, beforeWeek } = parts(history);
  const { said, heads, numbers, ways } = show(trueDoing(history));
  deepEqual(heads, [
    ["Today", "30 verses"],
    ["Last 7 days", "210 verses"],
    ["Your usual", "500 verses before today"],
  ]);
  deepEqual(numbers, [
    [today, week, usual].map((of) => speedText(of.speed)),
    [today, week, usual].map((of) => percentText(of.accuracy)),
  ]);
  deepEqual(ways, [
    [
      ["same", "same as usual"],
      ["same", `about the same as the ${speedText(beforeWeek.speed)} before`],
      null,
    ],
    [
      ["same", "same as usual"],
      [
        "same",
        `about the same as the ${percentText(beforeWeek.accuracy)} before`,
      ],
      null,
    ],
  ]);
  equal(
    said,
    `Today you typed as fast as usual, with the usual misses: about ${oneDecimal(100 * (1 - today.accuracy))} missed keys in every 100. ` +
      `You usually miss ${oneDecimal(100 * (1 - usual.accuracy))}.`,
  );
});

/** Every verse of these chapters, typed in one sitting. */
async function sitting(
  book: string,
  chapters: readonly number[],
  how: HistoryOptions,
) {
  const { chapters: texts } = await loadBook(Pack.BSB, book);
  const verses = chapters.flatMap((chapter) =>
    texts[chapter - 1].flatMap((text, v) =>
      text === ""
        ? []
        : [{ pack: Pack.BSB.id, book, chapter, verse: v + 1, text }],
    ),
  );
  return typeHistory(verses, { ...how, perDay: verses.length });
}

for (const [name, before, latest, word] of [
  [
    "longer verses with fewer misses",
    { book: "proverbs", chapters: [10, 22], missRate: 0.03 },
    { book: "acts", chapters: [13, 13], missRate: 0.022 },
    "fewer misses",
  ],
  [
    "shorter verses with more misses",
    { book: "acts", chapters: [10, 20], missRate: 0.022 },
    { book: "proverbs", chapters: [10, 12], missRate: 0.03 },
    "more misses",
  ],
] as const) {
  test(`ISC-185: after ${name} the sentence's word and its two numbers point the same way`, async () => {
    const typed = (
      { book, chapters: [from, to], missRate }: typeof before | typeof latest,
      until: number,
    ) =>
      sitting(
        book,
        Array.from({ length: to - from + 1 }, (_, i) => from + i),
        { until, missRate },
      );
    const records = [
      ...(await typed(before, now - 86_400_000)),
      ...(await typed(latest, now)),
    ];
    const history = historyOf(
      records.map((record) => ({
        ...{ pack: record.pack, book: record.book, chapter: record.chapter },
        ...{ verse: record.verse, ts: record.finishedAt },
        ...verseNumbers(record),
      })),
      records,
      { versesIn: () => 0, textOf: () => null },
    );
    const doing = doingNow(history, now)!;
    const { said, numbers } = show(doing);
    const right = numbers[1].map((text) => parseFloat(text!));
    const [today, , usual] = right.map((shown) => oneDecimal(100 - shown));
    equal(
      said,
      `Today you typed as fast as usual, with ${word}: about ${today} missed keys in every 100. You usually miss ${usual}.`,
    );
    equal(Number(today) < Number(usual), word === "fewer misses");
    // A count of misses a verse goes against the word here, as the one's verses are longer than the other's.
    equal(doing.today.missed! < doing.usual.missed!, word !== "fewer misses");
  });
}

// Few verses before the week, so "Your usual" is mostly the week's own and lies on the other side of its number.
for (const [name, before, week, last, shown, words] of [
  [
    "a better week and a worse day",
    [40, 0.95],
    [50, 0.98],
    [42, 0.955],
    [
      ["42.0", "47.7", "48.8"],
      ["95.5%", "97.3%", "97.6%"],
    ],
    [
      ["up", "faster than the 40.0 before"],
      ["up", "fewer misses, 95.0% before"],
    ],
  ],
  [
    "a worse week and a better day",
    [50, 0.98],
    [40, 0.95],
    [48, 0.975],
    [
      ["48.0", "42.3", "41.2"],
      ["97.5%", "95.7%", "95.4%"],
    ],
    [
      ["down", "slower than the 50.0 before"],
      ["down", "more misses, 98.0% before"],
    ],
  ],
] as const) {
  test(`ISC-185: after ${name} the week's words stand with the numbers they were decided against`, () => {
    const typed = (
      count: number,
      daysAgo: (i: number) => number,
      [wpm, accuracy]: readonly [number, number],
    ) =>
      Array.from({ length: count }, (_, i) => ({
        ...{ speed: wpm * 5, accuracy },
        ts: now - daysAgo(i) * 86_400_000 - (count - i) * 60_000,
      }));
    const history = historyOf(
      [
        ...typed(20, () => 8, before),
        ...typed(150, (i) => 6 - Math.floor(i / 25), week),
        ...typed(60, () => 0, last),
      ].map((row, i) => ({
        ...{ pack: Pack.BSB.id, book: "psalms", chapter: 119, verse: i + 1 },
        ...row,
      })),
      [],
      { versesIn: () => 0, textOf: () => null },
    );
    const { numbers, ways } = show(doingNow(history, now)!);
    deepEqual(numbers, shown);
    deepEqual(
      ways.map((line) => line[1]),
      words,
    );
  });
}

test("ISC-185: where the head is not drawn, each number's own label has the count of verses too", async () => {
  const { container } = render(
    <DoingTable doing={trueDoing(await typedHistory(530))} today={now} />,
  );
  const labels = [...container.querySelectorAll("tbody tr")].map((line) =>
    [...line.querySelectorAll("td > [data-gt=doing-of]")].map(
      (label) => label.textContent,
    ),
  );
  const said = [
    "Today, 30 verses",
    "Last 7 days, 210 verses",
    "Your usual, 500 verses before today",
  ];
  deepEqual(labels, [said, said]);
});

test("ISC-185: a planted change has its word and its shape, and more misses point down", async () => {
  const worse = show(
    trueDoing(
      await lastDay(530, ({ speed }) => ({
        speed: speed + 150,
        accuracy: 0.9,
      })),
    ),
  );
  deepEqual(worse.ways[0][0], ["up", "faster than usual"]);
  deepEqual(worse.ways[1][0], ["down", "more misses than usual"]);
  isTrue(
    worse.said.startsWith(
      "Today you typed faster than usual, with more misses: about ",
    ),
    worse.said,
  );
  cleanup();
  const better = show(
    trueDoing(
      await lastDay(530, ({ speed }) => ({ speed: speed - 150, accuracy: 1 })),
    ),
  );
  deepEqual(better.ways[0][0], ["down", "slower than usual"]);
  deepEqual(better.ways[1][0], ["up", "fewer misses than usual"]);
  isTrue(better.said.includes("about 0.0 missed keys in every 100"));
});

test("the first day is the usual, and is compared with nothing", async () => {
  const history = await typedHistory(12);
  const { said, heads, numbers, ways } = show(trueDoing(history));
  deepEqual(heads, [
    ["Today", "12 verses"],
    ["Last 7 days", "12 verses"],
    ["Your usual", "12 verses"],
  ]);
  equal(new Set(numbers[0]).size, 1);
  deepEqual(ways.flat().filter(Boolean), []);
  isTrue(
    said.startsWith("Today is your first day, so today is your usual: about "),
    said,
  );
});

test("a later visit names the day it speaks of, in the closed row too", async () => {
  const history = await typedHistory(530);
  const later = now + 86_400_000;
  const doing = trueDoing(history, later);
  const { said, heads } = show(doing, later);
  deepEqual(
    heads.map(([name]) => name),
    ["Dec 30", "7 days to Dec 30", "Your usual"],
  );
  equal(heads[2][1], `${plural(500, "verse")} before Dec 30`);
  isTrue(said.startsWith("On Dec 30 you typed"));
  const { speed, accuracy } = doing.today;
  equal(
    doingLine(doing, later),
    `Dec 30: ${speedText(speed)} a minute, ${percentText(accuracy)} right`,
  );
  isTrue(doingLine(trueDoing(history), now).startsWith("Today: "));
});

test("ISC-185: the misses said are what the shares shown leave of 100, also where nobody knows a verse's own count", async () => {
  const doing = trueDoing(await typedHistory(530));
  const { said, numbers } = show({
    ...doing,
    today: { ...doing.today, accuracy: 0.979, missed: null },
    todayAgainst: {
      ...doing.todayAgainst!,
      accuracy: { by: 0.008, least: 0.007, way: "up" },
    },
    usual: { ...doing.usual, accuracy: 0.971, missed: null },
  });
  deepEqual([numbers[1][0], numbers[1][2]], ["97.9%", "97.1%"]);
  equal(
    said,
    "Today you typed as fast as usual, with fewer misses: about 2.1 missed keys in every 100. You usually miss 2.9.",
  );
});

test("ISC-184, ISC-185: the closed row says what the engine gives it, and the open one shows it", async () => {
  const history = await typedHistory(99);
  const coach = {
    view: { history, pending: false },
    today: now,
  } as Partial<Coach> as Coach;
  const found = doingNow(history, now);
  const row = (open: boolean) => {
    const { container } = render(
      <RowDoing coach={coach} open={open} onToggle={() => {}} />,
    );
    return {
      line: container.querySelector("summary")!.textContent!,
      numbers: container.querySelectorAll('[data-gt="doing"]').length,
    };
  };
  const closed = row(false);
  const line = found == null ? "Nothing to show yet." : doingLine(found, now);
  isTrue(closed.line.includes(line), closed.line);
  equal(closed.numbers, 0);
  cleanup();
  equal(row(true).numbers, found == null ? 0 : 1);
});
