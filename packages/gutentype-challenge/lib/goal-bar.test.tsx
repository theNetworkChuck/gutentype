/* ISC-103, ISC-106 and ISC-115: what the shared goal bar says. */
import { test } from "node:test";
import { render } from "@testing-library/react";
import { deepEqual, equal, isFalse, isNull } from "rich-assert";
import { localDate } from "./daily/dates.ts";
import { GoalBar } from "./goal-bar.tsx";
import { goalCopy } from "./goal-copy.ts";

function show(minutes: number | null, goal: number, met = false) {
  const days =
    minutes == null ? [] : [{ date: localDate(), minutes, goal, met }];
  const r = render(<GoalBar view={{ days, goal, pending: false }} />);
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
    goal: "30",
    met: "false",
  });
  equal(show(null, 30).text, "0 of 30 minutes today");
  equal(show(0.5, 1).text, "0 of 1 minute today");
  equal(show(29.99, 30).text, "29 of 30 minutes today");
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
