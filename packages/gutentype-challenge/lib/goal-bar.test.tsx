/* ISC-103, ISC-106 and ISC-115: what the shared goal bar says. */
import { test } from "node:test";
import { render } from "@testing-library/react";
import { deepEqual, equal, isFalse, isNull } from "rich-assert";
import { localDate } from "./daily/dates.ts";
import { GoalBar } from "./goal-bar.tsx";
import { goalCopy } from "./goal-copy.ts";

function show(
  minutes: number | null,
  goal: number,
  met = false,
  { count = 0, learn = false }: { count?: number; learn?: boolean } = {},
) {
  const days =
    minutes == null ? [] : [{ date: localDate(), minutes, goal, met }];
  const r = render(
    <GoalBar
      learn={learn}
      view={{
        days,
        goal,
        pending: false,
        verses: { date: localDate(), count },
      }}
    />,
  );
  const root = r.container.querySelector<HTMLElement>("[data-gt=goal-bar]");
  const seen = {
    text: root?.textContent?.trim() ?? null,
    tick: r.container.querySelector("[data-sym=tick]") != null,
    length: root
      ?.querySelector<HTMLElement>(".gt-goal__bar i")
      ?.style.getPropertyValue("--c"),
    data: root && { ...root.dataset },
  };
  r.unmount();
  return seen;
}

test("today's minutes of the goal", () => {
  const short = show(12.9, 30);
  equal(short.text, "12 of 30 minutes today");
  isFalse(short.tick);
  equal(Number(short.length).toFixed(2), "0.43");
  deepEqual(short.data, {
    gt: "goal-bar",
    minutes: "12",
    verses: "0",
    goal: "30",
    met: "false",
  });
  equal(show(null, 30, false, { learn: true }).text, "0 of 30 minutes today");
  equal(show(0.5, 1, false, { learn: true }).text, "0 of 1 minute today");
  equal(show(29.99, 30).text, "29 of 30 minutes today");
});

test("ISC-215: today's verses, except on Learn's screens and for minutes without a verse", () => {
  equal(show(null, 10).text, "0 of 5 verses today");
  equal(show(2.9, 10).text, "0 of 5 verses today", "the first is under way");
  equal(show(4, 10).text, "4 of 10 minutes today");
  const three = show(8, 10, false, { count: 3 });
  equal(three.text, "3 of 5 verses today");
  equal(Number(three.length), 0.6);
  equal(
    show(8, 10, false, { count: 3, learn: true }).text,
    "8 of 10 minutes today",
  );
  equal(show(1, 10, true, { count: 5 }).text, "Goal met: 5 verses today");
  equal(show(10, 10, true, { count: 2 }).text, "Goal met: 10 minutes today");
});

test("a met goal says so with a mark and a word", () => {
  const met = show(30, 30, true);
  equal(met.text, "Goal met: 30 minutes today");
  equal(met.tick, true);
  equal(Number(met.length), 1);
  equal(show(1, 1, true).text, "Goal met: 1 minute today");
});

test("nothing at all without a goal, or before the records are read", () => {
  isNull(show(12, 0).text);
  const r = render(<GoalBar view={{ days: [], goal: 30, pending: true }} />);
  equal(r.container.innerHTML, "");
  r.unmount();
});

test("no string scolds or ranks", () => {
  const all = [
    goalCopy.minutesToday(1, 30),
    goalCopy.versesToday(1, 5),
    goalCopy.versesTyped(1),
    goalCopy.met,
    goalCopy.minutesTyped(2),
    goalCopy.askTitle,
    goalCopy.askNow,
    goalCopy.agree,
  ].join("\n");
  isNull(
    /\b(miss|missed|lost|lose|broke|broken|fail|failed|only|rank|level|points?|leaderboard)\b/i.exec(
      all,
    ),
  );
});
