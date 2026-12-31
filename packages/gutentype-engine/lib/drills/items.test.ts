import { deepEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import { historyOf } from "../history.ts";
import { type Keystroke } from "../record.ts";
import { type CostlyWord, phraseAround } from "../words.ts";
import { wordItems } from "./items.ts";
import { startWords, typeWord } from "./pass.ts";
import { safeFrom } from "./safe.ts";

const safe = safeFrom({
  pack: "bsb",
  blocklist: ["bald"],
  divineNames: ["lord", "god"],
});

const costly = (verse: string, word: string, lost = 1000): CostlyWord => {
  const start = verse.indexOf(word);
  return {
    ...{ pack: "bsb", book: "acts", chapter: 13, verse: 1 },
    ...{ word, speed: 200, misses: 1, lost },
    phrase: phraseAround(verse, [start, start + word.length]),
  };
};
const facts = { versesIn: () => 0, textOf: () => null };
/** The verse typed, each key in 150 ms, with a missed key at these characters. */
const typed = (text: string, missed: readonly number[] = []) =>
  historyOf(
    [],
    [
      {
        ...{ pack: "bsb", book: "acts", chapter: 13, verse: 1 },
        ...{ finishedAt: 1_000_000, touch: false },
        keys: keysOf(text, missed),
      },
    ],
    facts,
  );
const keysOf = (text: string, missed: readonly number[] = []): Keystroke[] =>
  [...text].map((expected, i) => ({
    ...{ expected, ms: i === 0 ? 0 : 150 },
    ...(missed.includes(i) && { wrong: "#" }),
  }));
const phraseOf = (verse: string, word: string) =>
  safe.phrase(costly(verse, word).phrase)?.text ?? null;

test("ISC-197: the words that cost most keep their order, five at most, without the ones the lists keep out", () => {
  const verse = "one two three four five six seven bald eight nine";
  const words = ["six", "bald", "two", "nine", "one", "four", "three"];
  const items = wordItems(
    words.map((word) => costly(verse, word)),
    typed(verse, [verse.indexOf("six")]).typings,
    safe,
  );
  deepEqual(
    items.map(({ word }) => word),
    ["six", "two", "nine", "one", "four"],
  );
  equal(items[0].phrase.text, "three four five six seven");
  equal(items[2].phrase.text, "eight nine");
  deepEqual(items[0].before, { speed: 400, misses: 1 });
  equal("lost" in items[0], false);
});

test("ISC-199: a word that comes several times has the same measure before the drill and in it", () => {
  const verse = "Then the men saw the city and the sea by the road";
  // A missed key at three of its four places: 0.75 each time, and 3 in the chapter.
  const places = [...verse.matchAll(/\bthe\b/g)].map(({ index }) => index);
  equal(places.length, 4);
  const history = typed(verse, places.slice(1));
  const { typings } = history;
  const word = { ...costly(verse, "the"), misses: 3 };
  const [item] = wordItems([word], typings, safe);
  deepEqual(item.before, { speed: 400, misses: 0.75 });

  // Typed in the drill just as in Read, it is the same number: nothing got better or worse.
  const { text, mark } = item.phrase;
  let run = startWords({
    kind: "words",
    request: { kind: "words", pack: "bsb", book: "acts", chapter: 13 },
    items: [item],
  });
  for (const missed of [[mark[0]], [mark[0]], [mark[0]], []])
    run = typeWord(run, keysOf(text, missed));
  deepEqual(run.words[0].drilled, item.before);
});

test("ISC-199: a word's speed before the drill counts each of its places alike, as the drill's does", () => {
  const verse = "Then the men saw the city";
  const [record] = typed(verse).typings.map(({ record }) => record!);
  const slow = verse.lastIndexOf("the");
  const keys = record.keys.map((key, i) =>
    i >= slow && i < slow + 3 ? { ...key, ms: 600 } : key,
  );
  const { typings } = historyOf([], [{ ...record, keys }], facts);
  const [item] = wordItems([costly(verse, "the")], typings, safe);
  // 400 and 100, not the 160 that all six keys together make.
  equal(item.before.speed, 250);
});

test("ISC-197: a phrase stops before a blocked word, and never begins or ends with a divine name", () => {
  const verse = "He gave the Lord’s bald man a “bald” coat, and the Lord God";
  equal(phraseOf(verse, "man"), "man a");
  equal(phraseOf(verse, "bald"), null);
  equal(phraseOf(verse, "coat"), "coat, and the");
  // A divine name can be drilled between its own words, and not where the verse or a blocked word ends them.
  equal(
    phraseOf("And the Lord said to him", "Lord"),
    "And the Lord said to him",
  );
  equal(phraseOf("And he saw the Lord.", "Lord"), null);
  equal(phraseOf("And the Lord bald said", "Lord"), null);
  // Where the marked part is in the phrase moves with its beginning.
  const { start, mark, text } = safe.phrase(costly(verse, "coat").phrase)!;
  equal([...verse].slice(start + mark[0], start + mark[1]).join(""), "coat");
  equal([...text].slice(...mark).join(""), "coat");
});

test("one key that nothing comes before cannot be timed, so it is not drilled", () => {
  const itemsOf = (verse: string, word: string) =>
    wordItems([costly(verse, word)], typed(verse).typings, safe);
  deepEqual(itemsOf("A man went out", "A"), []);
  equal(itemsOf("Go, a man went", "a").length, 1);
});
