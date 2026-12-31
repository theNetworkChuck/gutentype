// ISC-198: every drill holds to the pass mark it states. Seeded key sequences, one rule at a time.
import { deepEqual, equal, ok, throws } from "node:assert/strict";
import { test } from "node:test";
import {
  cleanRuns,
  type DrillItem,
  type DrillNumbers,
  type Keystroke,
  mostRounds,
  passesVerse,
  phraseAround,
  startWords,
  typeWord,
  type VerseDrill,
  type WordDrill,
  type WordRun,
} from "@gutentype/engine";

const verse =
  "And having vanquished seven nations in Canaan, He gave their land to His people.";
const ref = { pack: "bsb", book: "acts", chapter: 13, verse: 19 };

const item = (word: string): DrillItem => {
  const start = verse.indexOf(word);
  return {
    ...ref,
    word,
    phrase: phraseAround(verse, [start, start + word.length]),
    before: { speed: 250, misses: 2 },
  };
};

const drillOf = (...words: string[]): WordDrill => ({
  kind: "words",
  request: { kind: "words", pack: "bsb", book: "acts", chapter: 13 },
  items: words.map(item),
});

/** The phrase to type now, with a miss at these characters of it, and every key after the first in `ms`. */
function keys(run: WordRun, misses: number[] = [], ms = 200): Keystroke[] {
  const chars = [...run.words[run.at!].item.phrase.text];
  return chars.map((expected, i) => ({
    expected,
    ms: i === 0 ? 0 : ms,
    ...(misses.includes(i) && { wrong: "x" }),
  }));
}

const inside = (run: WordRun) => run.words[run.at!].item.phrase.mark[0];
const clean = (run: WordRun, ms?: number) => typeWord(run, keys(run, [], ms));
const miss = (run: WordRun) => typeWord(run, keys(run, [inside(run)]));

test("three clean in a row pass a word, and two do not", () => {
  let run = startWords(drillOf("vanquished"));
  deepEqual([run.words[0].clean, run.words[0].passed], [0, false]);
  for (const count of [1, 2]) {
    run = clean(run);
    deepEqual(
      [run.words[0].clean, run.words[0].passed, run.at],
      [count, false, 0],
    );
  }
  run = clean(run);
  equal(cleanRuns, 3);
  deepEqual([run.words[0].clean, run.words[0].passed, run.at], [3, true, null]);
  equal(typeWord(run, []), run, "a drill that is over stays so");
});

test("two clean and a miss leave the count at 0, and the word comes round again", () => {
  let run = miss(clean(clean(startWords(drillOf("vanquished")))));
  deepEqual(
    [run.words[0].clean, run.words[0].sentBack, run.words[0].passed, run.at],
    [0, true, false, 0],
  );
  run = clean(run);
  deepEqual([run.words[0].clean, run.words[0].sentBack], [1, false]);
  run = clean(clean(run));
  equal(run.words[0].passed, true);
});

test("a miss at every place inside the marked word counts, and at every place outside it changes nothing", () => {
  const two = clean(clean(startWords(drillOf("vanquished"))));
  const { text, mark } = two.words[0].item.phrase;
  ok(mark[0] > 0 && mark[1] < text.length);
  for (let i = 0; i < text.length; i++) {
    const { clean, passed, sentBack, drilled } = typeWord(two, keys(two, [i]))
      .words[0];
    const counts = i >= mark[0] && i < mark[1];
    deepEqual(
      [clean, passed, sentBack],
      counts ? [0, false, true] : [3, true, false],
      `character ${i}`,
    );
    equal(drilled!.misses, counts ? 1 / 3 : 0);
  }
  // A key that was skipped is a miss as well.
  const skipped = keys(two).map((key, i) =>
    i === mark[0] ? { ...key, wrong: null } : key,
  );
  equal(typeWord(two, skipped).words[0].clean, 0);
});

test("the words come round in order, without those that passed, until each has passed", () => {
  let run = startWords(drillOf("vanquished", "nations", "people"));
  const seen: string[] = [];
  // The second word is missed once, in its first round.
  while (run.at != null) {
    const { word } = run.words[run.at].item;
    seen.push(`${run.round} ${word}`);
    ok(seen.length < 100);
    run = word === "nations" && run.round === 1 ? miss(run) : clean(run);
  }
  deepEqual(seen, [
    ...[1, 2, 3].flatMap((n) => [
      `${n} vanquished`,
      `${n} nations`,
      `${n} people`,
    ]),
    "4 nations",
  ]);
  ok(run.words.every(({ passed }) => passed));
});

test("after twelve rounds a word that has not passed is left as not passed", () => {
  let run = startWords(drillOf("vanquished", "nations"));
  let typed = 0;
  while (run.at != null) {
    run =
      run.at === 0 ? clean(run) : run.round % 3 === 0 ? miss(run) : clean(run);
    typed++;
    ok(typed < 100);
  }
  equal(mostRounds, 12);
  equal(typed, 3 + 12);
  deepEqual(
    run.words.map(({ passed }) => passed),
    [true, false],
  );
});

test("the drill's numbers are the marked part's, a mean of its typings, without a stop", () => {
  let run = startWords(drillOf("vanquished"));
  run = clean(run, 200); // 300 a minute
  equal(Math.round(run.words[0].drilled!.speed), 300);
  run = clean(run, 100); // 600
  equal(Math.round(run.words[0].drilled!.speed), 450);
  const [start] = run.words[0].item.phrase.mark;
  const stopped = keys(run, [start + 1], 200).map((key, i) =>
    i === start ? { ...key, ms: 60_000 } : key,
  );
  run = typeWord(run, stopped);
  equal(Math.round(run.words[0].drilled!.speed), 400);
  equal(run.words[0].drilled!.misses, 1 / 3);
});

/** The phrase typed clean, and the marked part in no time: Keybr does that to a key typed right after a skipped one. */
const untimed = (run: WordRun): WordRun => {
  const { mark } = run.words[run.at!].item.phrase;
  return typeWord(
    run,
    keys(run).map((key, i) =>
      i >= mark[0] && i < mark[1] ? { ...key, ms: 0 } : key,
    ),
  );
};
/** 300 a minute, then 600. */
const slow = (run: WordRun) => clean(run, 200);
const quick = (run: WordRun) => clean(run, 100);

test("ISC-199: a round that could not be timed is not in the mean, wherever it comes", () => {
  for (const rounds of [
    [slow, untimed, quick],
    [untimed, slow, quick],
    [slow, quick, untimed],
  ]) {
    let run = startWords(drillOf("vanquished"));
    for (const type of rounds) run = type(run);
    const [{ passed, drilled }] = run.words;
    equal(passed, true, "a round without a time is still clean");
    equal(Math.round(drilled!.speed), 450);
  }
  // The misses are a mean over the same rounds.
  let run = startWords(drillOf("vanquished"));
  for (const type of [untimed, miss, slow]) run = type(run);
  equal(run.words[0].drilled!.misses, 1 / 2);
});

test("ISC-199: a word that no round could time has no numbers, and passes all the same", () => {
  let run = startWords(drillOf("vanquished"));
  while (run.at != null) run = untimed(run);
  deepEqual([run.words[0].passed, run.words[0].drilled], [true, null]);
});

test("what was typed has to be the phrase, and nothing in a run changes", () => {
  const run = startWords(drillOf("vanquished"));
  const before = JSON.stringify(run);
  throws(() => typeWord(run, keys(run).slice(1)), RangeError);
  miss(run);
  equal(JSON.stringify(run), before);
});

const verseDrill = { ...ref, text: verse, finishedAt: 1 };
const before: DrillNumbers = { speed: 250, misses: 6 };

test("the clean verse passes at one miss, and not at two", () => {
  const drill: VerseDrill = {
    ...{ ...verseDrill, before, request: { kind: "clean" } },
    ...{ kind: "clean", mostMisses: 1 },
  };
  const passes = (misses: number) => passesVerse(drill, { speed: 1, misses });
  deepEqual([0, 1, 2, 6].map(passes), [true, true, false, false]);
});

test("the faster verse passes at the speed it states, and not under it, whatever was missed", () => {
  const drill: VerseDrill = {
    ...{ ...verseDrill, before, request: { kind: "fast" } },
    ...{ kind: "fast", leastSpeed: 275 },
  };
  const passes = (wpm: number) =>
    passesVerse(drill, { speed: wpm * 5, misses: 9 });
  deepEqual([50, 54.9, 55, 70].map(passes), [false, false, true, true]);
  // As the page shows it: what reads "55.0" has passed.
  deepEqual([54.94, 54.96].map(passes), [false, true]);
});
