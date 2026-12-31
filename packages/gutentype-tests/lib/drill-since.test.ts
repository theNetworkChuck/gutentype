// ISC-200: a drilled thing shows how it has gone in Read since, worked out from keystroke records finished after the
// drill and from nothing else (ISC-158).
import { deepEqual, equal, ok } from "node:assert/strict";
import { test } from "node:test";
import { loadBook, loadLearn, Pack } from "@gutentype/content";
import {
  drilledSince,
  type DrilledThing,
  type DrillNumbers,
  type DrillRequest,
  type DrillResult,
  type DrillResultItem,
  type History,
  historyOf,
  type HistoryRow,
  makeDrill,
  spotPlaces,
  type TypedVerse,
  typeHistory,
  type VerseFacts,
  type VerseLocation,
  verseNumbers,
} from "@gutentype/engine";
import { coachVerses } from "@gutentype/tools/lib/seed.ts";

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
    // Before is each time in the latest 32 verses up to the drill that have it, not the moment it was drilled for.
    const usual = before
      .map((record) => typingsOf([record], item.word!.toLowerCase()))
      .filter((typed) => typed.length > 0)
      .slice(-32)
      .flat();
    close(item.before.speed, average(usual.map(({ speed }) => speed)), "was");
    close(item.before.misses, average(usual.map((o) => o.misses)), "missed");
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

test("ISC-200: what was drilled and could not be timed is in the list all the same", () => {
  const history = historyOf([], [...before, ...after], facts);
  const listed = (more: Partial<DrillResult>, passed: boolean) =>
    drilledSince(
      [drill([item("synagogue", { drilled: null, passed })], more)],
      history,
    ).map(({ item, times }) => [item.word, item.passed, times > 0]);
  deepEqual(listed({}, true), [["synagogue", true, true]]);
  // Everything in a finished drill was typed, and a word that passed was, wherever the drill was left.
  deepEqual(listed({ passed: false }, false), [["synagogue", false, true]]);
  const left = { finished: false, passed: false };
  deepEqual(listed(left, true), [["synagogue", true, true]]);
  deepEqual(listed(left, false), []);
  // Of two places of one thing, the one that was timed has the speed.
  const [thing] = drilledSince(
    [drill([item("synagogue", { drilled: null }), item("synagogue")])],
    history,
  );
  deepEqual(thing.item.drilled, { speed: 330, misses: 0 });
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
  // Before is every comma of the latest 32 verses that have one, and not the two that were drilled.
  const commas = before
    .map(({ keys, verse }) => {
      const text = chapter[verse - 1];
      return spotPlaces(text, spot)
        .filter(([start, end]) => text.slice(start, end) === ", ")
        .map(([start]) => 120_000 / (keys[start].ms + keys[start + 1].ms));
    })
    .filter((speeds) => speeds.length > 0)
    .slice(-32);
  equal(commas.length, 32);
  close(comma.item.before.speed, average(commas.flat()), "before");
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

/* ---------- Nothing says a drill worked until Read typing after it shows it ---------- */

const read = (await coachVerses(530)).slice(-300);
const readTexts = new Map(read.map((verse) => [verseAt(verse), verse.text]));
const readFacts: VerseFacts = {
  versesIn: () => 0,
  textOf: (verse) => readTexts.get(verseAt(verse)) ?? null,
};
const lists = { pack: "bsb", ...(await loadLearn(Pack.BSB)) };
const last = read.at(-1)!;
const kinds: Readonly<Record<string, DrillRequest>> = {
  "a letter": { kind: "spot", spot: { level: "letter", value: "t" } },
  "a word": { kind: "spot", spot: { level: "word", value: "the" } },
  "capitals": { kind: "spot", spot: { level: "symbol", value: "capitals" } },
  "the words of a chapter": {
    ...{ kind: "words", pack: "bsb" },
    ...{ book: last.book, chapter: last.chapter },
  },
  "the clean verse": { kind: "clean" },
  "the faster verse": { kind: "fast" },
};

function verseAt({ book, chapter, verse }: VerseLocation) {
  return `${book} ${chapter}:${verse}`;
}

/** The drill that a button on Learn would start, done and passed. */
function doneDrill(request: DrillRequest, history: History): DrillResult {
  const made = makeDrill(request, history, lists)!;
  const items: readonly Omit<DrillResultItem, "drilled" | "passed">[] =
    "items" in made ? made.items : [{ ...made, word: null }];
  return {
    ...{ id: "d", at: drilledAt, request, finished: true, passed: true },
    items: items.map(({ pack, book, chapter, verse, word, before }) => ({
      ...{ pack, book, chapter, verse, word, before },
      ...{ drilled: before, passed: true },
    })),
  };
}

/** Twenty typists read 300 verses, do one drill of each kind and read the same verses again, so much faster. */
function drilledByTwenty(faster: number) {
  const found = new Map<string, DrilledThing[]>();
  for (let seed = 1; seed <= 20; seed++) {
    const first = typeHistory(read, {
      until: drilledAt - 1,
      seed: seed * 10_000,
    });
    const again = typeHistory(read, {
      until: drilledAt + 20 * day,
      seed: seed * 10_000 + 1000,
      wpm: 90 * faster,
    });
    const history = historyOf([], first, readFacts);
    const later = historyOf([], [...first, ...again], readFacts);
    for (const [kind, request] of Object.entries(kinds)) {
      const things = drilledSince([doneDrill(request, history)], later);
      found.set(kind, [...(found.get(kind) ?? []), ...things]);
    }
  }
  return found;
}

/**
 * How many of so many looks may say "better" by chance. A change is named beyond 2.5 standard errors. A person who does
 * not change passes that upward 6 times in 1,000 with many verses, and 13 times in 1,000 with the fewest that are looked
 * at, 8 on each side (Student's t with 14 degrees of freedom). The bound is the number that a chance of 13 in 1,000 goes
 * over less than once in 1,000 tries.
 */
function byChance(looks: number): number {
  const chance = 0.013;
  let term = (1 - chance) ** looks;
  let sum = term;
  let most = 0;
  while (1 - sum >= 0.001) {
    term *= ((looks - most) / (most + 1)) * (chance / (1 - chance));
    sum += term;
    most++;
  }
  return most;
}

test("ISC-200: a person who has not changed is told better no more often than by chance", () => {
  // Written out, so that the bound cannot grow unseen.
  deepEqual([20, 100].map(byChance), [3, 6]);
  for (const [kind, things] of drilledByTwenty(1)) {
    ok(things.length >= 20, kind);
    ok(
      things.every(({ times }) => times > 0),
      `${kind}: all of it was typed again`,
    );
    const looked = things.filter(({ change }) => change != null);
    if (kind.endsWith("verse")) {
      equal(looked.length, 0, `${kind}: one verse typed again says nothing`);
      continue;
    }
    ok(looked.length >= 20, `${kind}: ${looked.length} had enough typing`);
    const most = byChance(looked.length);
    const faster = looked.filter(({ change }) => change!.speed === "up");
    const cleaner = looked.filter(({ change }) => change!.misses === "down");
    for (const better of [faster, cleaner])
      ok(
        better.length <= most,
        `${kind}: ${better.length} of ${looked.length}, by chance ${most}`,
      );
  }
});

test("ISC-200: a person who got a third faster is told so, where there is enough typing to tell", () => {
  for (const [kind, things] of drilledByTwenty(4 / 3)) {
    const looked = things.filter(({ change }) => change != null);
    if (kind.endsWith("verse")) {
      equal(looked.length, 0, kind);
      continue;
    }
    ok(looked.length >= 20, kind);
    const faster = looked.filter(({ change }) => change!.speed === "up");
    ok(
      faster.length >= 0.95 * looked.length,
      `${kind}: ${faster.length} of ${looked.length}`,
    );
  }
});

test("ISC-200: a verse is told better only once it was typed often enough, before the drill and since", () => {
  const verse = { ...place, verse: 9, text: chapter[8] };
  const typed = (count: number, until: number, wpm: number, missRate: number) =>
    typeHistory(Array<typeof verse>(count).fill(verse), {
      ...{ until, wpm, missRate, seed: wpm },
    });
  const told = (earlier: number, later: number) =>
    drilledSince(
      [drill([item(null, { verse: 9 })], { request: { kind: "clean" } })],
      historyOf(
        [],
        [
          ...typed(earlier, drilledAt - 1, 60, 0.15),
          ...typed(later, drilledAt + day, 120, 0.01),
        ],
        facts,
      ),
    )[0];
  for (const [earlier, later] of [
    [1, 1],
    [1, 20],
    [20, 1],
    [7, 8],
    [8, 7],
  ]) {
    const { change, times, since } = told(earlier, later);
    equal(change, null, `${earlier} before, ${later} since`);
    equal(times, later);
    ok(since != null, "the numbers are there all the same");
  }
  deepEqual(told(12, 12).change, { speed: "up", misses: "down" });
});

test("ISC-200: a chapter's words are compared with how they went in other chapters", () => {
  const { book, chapter } = last;
  const isThere = (verse: VerseLocation) =>
    verse.book === book && verse.chapter === chapter;
  // Slow in that chapter and nowhere else.
  const first = typeHistory(read, { until: drilledAt - 1, swing: 0 }).map(
    (record) =>
      isThere(record)
        ? {
            ...record,
            keys: record.keys.map((key) => ({ ...key, ms: key.ms * 2 })),
          }
        : record,
  );
  const result = drill([item("the", { book, chapter, verse: last.verse })], {
    request: { kind: "words", pack: "bsb", book, chapter },
  });
  const [the] = drilledSince([result], historyOf([], first, readFacts));
  const elsewhere = typingsOf(
    first.filter((record) => !isThere(record)),
    "the",
  );
  const usual = average(elsewhere.map(({ speed }) => speed));
  ok(Math.abs(the.item.before.speed / usual - 1) < 0.05);
  // Typed in no other chapter, it has its numbers and nothing is said of a change.
  const only = [
    ...first.filter(isThere),
    ...typeHistory(read.filter(isThere), {
      ...{ until: drilledAt + 5 * day, wpm: 200, swing: 0 },
    }),
  ];
  const [alone] = drilledSince([result], historyOf([], only, readFacts));
  ok(alone.times >= 8);
  ok(alone.since!.speed > 2 * alone.item.before.speed);
  equal(alone.change, null);
});
