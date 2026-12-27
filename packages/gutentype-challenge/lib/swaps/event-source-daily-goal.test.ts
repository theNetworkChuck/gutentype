/* ISC-106: Keybr's own daily-goal alert never fires, whatever Learn reports. */
import { test } from "node:test";
import { equal } from "rich-assert";
import { DailyGoalEvents } from "./event-source-daily-goal.ts";

test("Keybr's goal alert has nothing to report", () => {
  let heard = 0;
  const events = new DailyGoalEvents({ goal: 1, value: 1 });
  events.append({}, () => heard++);
  events.append({}, () => heard++);
  equal(heard, 0);
});
