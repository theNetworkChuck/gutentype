// ISC-200: a drilled thing shows how it has gone in Read since, worked out from keystroke records finished after the
// drill and from nothing else (ISC-158).
import { deepEqual, equal, ok } from "node:assert/strict";
import { test } from "node:test";
import { loadBook, Pack } from "@gutentype/content";
import {
  drilledSince,
  type DrillNumbers,
  type DrillRequest,
  type DrillResult,
  type DrillResultItem,
  historyOf,
  type HistoryRow,
  spotPlaces,
  type TypedVerse,
  typeHistory,
  type VerseFacts,
  verseNumbers,
} from "@gutentype/engine";

const place = { pack: "bsb", book: "acts", chapter: 13 };
const chapter = (await loadBook(Pack.BSB, "acts")).chapters[12];
const verses = chapter.map((text, v) => ({ ...place, verse: v + 1, text }));
const facts: VerseFacts = {
  versesIn: () => chapter.length,
  textOf: ({ verse }) => chapter[verse - 1],
};

const drilledAt = Date.UTC(2026, 11, 20, 18);
const day = 86_400_000;
/** Acts 13 before the drill and again after it, with a missed key here and there. */
const before = typeHistory(verses, { until: drilledAt - 1, missRate: 0.05 });
const after = typeHistory(verses, {
  until: drilledAt + 5 * day,
  seed: 77,
  missRate: 0.05,
});

const was: DrillNumbers = { speed: 255, misses: 2 };
const item = (
  word: string | null,
  more: Partial<DrillResultItem> = {},
): DrillResultItem => ({
  ...{ ...place, verse: 14, word, before: was },
  ...{ drilled: { speed: 330, misses: 0 }, passed: true, ...more },
});
const words: DrillRequest = { kind: "words", ...place };
const drill = (
  items: readonly DrillResultItem[],
  more: Partial<DrillResult> = {},
): DrillResult => ({
  ...{ id: "d1", at: drilledAt, request: words },
  ...{ finished: true, passed: true, items, ...more },
});

/** The word's typings in these records, counted here by themselves. */
function typingsOf(records: readonly TypedVerse[], word: string) {
  return records.flatMap(({ keys }) => {
    const text = keys.map(({ expected }) => expected).join("");
    return [...text.matchAll(/[A-Za-z]+/g)]
      .filter(([found]) => found.toLowerCase() === word)
      .map(({ index }) => {
        const part = keys.slice(index, index + word.length);
        const timed = index === 0 ? part.slice(1) : part;
        const time = timed.reduce((sum, { ms }) => sum + ms, 0);
        return {
          speed: (timed.length * 60_000) / time,
          misses: part.filter(({ wrong }) => wrong !== undefined).length,
        };
      });
  });
}
const average = (numbers: readonly number[]) =>
  numbers.reduce((a, b) => a + b, 0) / numbers.length;
function close(actual: number, expected: number, what: string) {
  ok(Math.abs(actual - expected) < 1e-6, `${what}: ${actual}, ${expected}`);
}

test("the count, the speed and the misses since are those of the Read typing after the drill", () => {
  const history = historyOf([], [...before, ...after], facts);
  const drilled = ["synagogue", "the", "Barnabas"];
  const things = drilledSince([drill(drilled.map((w) => item(w)))], history);
  deepEqual(
    things.map(({ item }) => item.word),
    drilled,
  );
  for (const { item, times, since, result } of things) {
    const typed = typingsOf(after, item.word!.toLowerCase());
    ok(typed.length >= 2, item.word!);
    equal(times, typed.length, item.word!);
    close(since!.speed, average(typed.map(({ speed }) => speed)), "speed");
    close(since!.misses, average(typed.map(({ misses }) => misses)), "misses");
    deepEqual(item.before, was);
    equal(result.at, drilledAt);
  }
});

test("where it has not come up since, it says so", () => {
  const only = drilledSince(
    [drill([item("synagogue")])],
    historyOf([], before, facts),
  );
  equal(only.length, 1);
  deepEqual([only[0].times, only[0].since], [0, null]);
  // A word that is only a part of another has not come up either.
  const [part] = drilledSince(
    [drill([item("syna")])],
    historyOf([], [...before, ...after], facts),
  );
  deepEqual([part.times, part.since], [0, null]);
});

test("a verse that was typed before the drill or has no record is not counted", () => {
  const rowOf = (record: TypedVerse): HistoryRow => {
    const { speed, accuracy } = verseNumbers(record);
    const { verse, finishedAt } = record;
    return { ...place, verse, speed, accuracy, ts: finishedAt };
  };
  const rows = after.map(rowOf);
  const history = historyOf(rows, before, facts);
  const [word] = drilledSince([drill([item("the")])], history);
  deepEqual([word.times, word.since], [0, null]);
  // Finished at the drill's own moment, and one after it.
  const at = (finishedAt: number) => ({ ...after[13], finishedAt });
  const count = (finishedAt: number) =>
    drilledSince(
      [drill([item("synagogue")])],
      historyOf([], [at(finishedAt)], facts),
    )[0].times;
  deepEqual([count(drilledAt), count(drilledAt + 1)], [0, 1]);
});

test("a drill typed again changes neither the count nor the speed since", () => {
  const history = historyOf([], [...before, ...after], facts);
  const one = drill([item("synagogue")]);
  const [first] = drilledSince([one], history);
  // More drills of other things, and of the same one before it.
  const more = [
    drill([item("nations")], { id: "d2", at: drilledAt + day }),
    drill([item("synagogue", { passed: false })], { id: "d0", at: 1 }),
  ];
  const again = drilledSince([...more, one], history);
  deepEqual(
    again.map(({ item }) => item.word),
    ["nations", "synagogue"],
    "each once, the latest drilled first",
  );
  deepEqual(again[1], first);
});

test("each thing once, from the latest drill it was typed in", () => {
  const history = historyOf([], after, facts);
  const earlier = drill([item("Synagogue"), item("nations")], { id: "d0" });
  const later = drill(
    [
      item("synagogue", { passed: false }),
      item("nations", { drilled: null, passed: false }),
    ],
    // Verse 14 has the word, and was typed again just before this one.
    { id: "d1", at: after[13].finishedAt, finished: false, passed: false },
  );
  const things = drilledSince([later, earlier], history);
  deepEqual(
    things.map(({ item, result }) => [item.word, result.id, item.passed]),
    // The second was not reached in the later one, so the earlier one stands for it.
    [
      ["synagogue", "d1", false],
      ["nations", "d0", true],
    ],
  );
  ok(things[0].times < drilledSince([earlier], history)[0].times);
});

test("a verse drill's thing is its verse, whichever way it was drilled", () => {
  const history = historyOf([], [...before, ...after], facts);
  const clean = drill([item(null, { verse: 9 })], {
    request: { kind: "clean" },
  });
  const fast = drill([item(null, { verse: 9 })], {
    ...{ id: "d2", at: drilledAt + 1, request: { kind: "fast" } },
  });
  const things = drilledSince([clean, fast], history);
  equal(things.length, 1);
  equal(things[0].result.id, "d2");
  const { speed, missed } = verseNumbers(after[8]);
  equal(things[0].times, 1);
  deepEqual(things[0].since, { speed, misses: missed });
});

test("the places of a spot count wherever the spot comes with the same characters", () => {
  const spot = { level: "pattern", value: "after-comma" } as const;
  const history = historyOf([], [...before, ...after], facts);
  const places = [
    item(", "),
    item(", ", { before: { speed: 145, misses: 0 }, passed: false }),
  ];
  const [comma, ...more] = drilledSince(
    [drill(places, { request: { kind: "spot", spot } })],
    history,
  );
  equal(more.length, 0, "every comma with a space after it is one thing");
  const typed = after.flatMap(({ verse }) =>
    spotPlaces(chapter[verse - 1], spot).filter(
      ([start, end]) => chapter[verse - 1].slice(start, end) === ", ",
    ),
  );
  ok(typed.length > 20);
  equal(comma.times, typed.length);
  deepEqual(comma.item.before, { speed: 200, misses: 1 });
  equal(comma.item.passed, false);
  // A capital is another thing than the same letter in a word.
  const capitals = { level: "symbol", value: "capitals" } as const;
  const [letter] = drilledSince(
    [drill([item("B")], { request: { kind: "spot", spot: capitals } })],
    history,
  );
  // Without the one that begins a verse, if there is one: nothing times a first key.
  equal(letter.times, chapter.join("\n").match(/(?<!^)B/gm)!.length);
});

test("a stop is not slow typing, here either", () => {
  const [record] = after.filter(({ verse }) => verse === 14);
  const text = chapter[13];
  const start = text.indexOf("synagogue");
  const even = record.keys.map((key) => ({ ...key, ms: 150 }));
  const since = (keys: TypedVerse["keys"]) =>
    drilledSince(
      [drill([item("synagogue")])],
      historyOf([], [{ ...record, keys }], facts),
    )[0].since!.speed;
  equal(Math.round(since(even)), 400);
  const stopped = even.with(start, { ...even[start], ms: 20_000 });
  equal(Math.round(since(stopped)), 400);
});
