/* ISC-103: Read's time is the gaps between the keys of a verse, none longer than ten seconds. */
import { test } from "node:test";
import { type DaysStore } from "@gutentype/challenge";
import { deepEqual, equal } from "rich-assert";
import { VerseMinutes } from "./minutes.ts";

function counting() {
  const added: number[] = [];
  const add = async (elapsedMs: number) => {
    added.push(elapsedMs);
    return null;
  };
  return { added, store: { add } as unknown as DaysStore };
}

test("the gaps of a verse are added up and handed over once a second", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const { added, store } = counting();
  const minutes = new VerseMinutes(store);
  for (const at of [5000, 5100, 5250, 5400]) minutes.key(at);
  deepEqual(added, [], "a keystroke writes nothing");
  t.mock.timers.tick(1000);
  deepEqual(added, [400]);
  t.mock.timers.tick(5000);
  equal(added.length, 1, "nothing typed, nothing added");
});

test("a page being left hands over what it has while it can still be written", () => {
  const { added, store } = counting();
  const minutes = new VerseMinutes(store);
  const stop = minutes.watch();
  minutes.key(1000);
  minutes.key(4000);
  window.dispatchEvent(new window.Event("beforeunload"));
  deepEqual(added, [3000]);
  window.dispatchEvent(new window.Event("pagehide"));
  deepEqual(added, [3000], "and only once");
  minutes.key(5000);
  window.dispatchEvent(new window.Event("pagehide"));
  deepEqual(added, [3000, 1000]);
  stop();
  minutes.key(6000);
  window.dispatchEvent(new window.Event("beforeunload"));
  equal(added.length, 2);
  minutes.flush();
});

test("a pause counts for ten seconds at most, and the way from verse to verse for nothing", () => {
  const { added, store } = counting();
  const minutes = new VerseMinutes(store);
  minutes.key(1000);
  minutes.key(200_000);
  minutes.begin();
  deepEqual(added, [10_000]);
  minutes.key(260_000);
  minutes.key(260_300);
  minutes.flush();
  deepEqual(added, [10_000, 300]);
});
