import { deepEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import { type CostlyWord, phraseAround } from "../words.ts";
import { wordItems } from "./items.ts";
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
const phraseOf = (verse: string, word: string) =>
  safe.phrase(costly(verse, word).phrase)?.text ?? null;

test("ISC-197: the words that cost most keep their order, five at most, without the ones the lists keep out", () => {
  const verse = "one two three four five six seven bald eight nine";
  const words = ["six", "bald", "two", "nine", "one", "four", "three"];
  const items = wordItems(
    words.map((word) => costly(verse, word)),
    safe,
  );
  deepEqual(
    items.map(({ word }) => word),
    ["six", "two", "nine", "one", "four"],
  );
  equal(items[0].phrase.text, "three four five six seven");
  equal(items[2].phrase.text, "eight nine");
  deepEqual(items[0].before, { speed: 200, misses: 1 });
  equal("lost" in items[0], false);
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
  deepEqual(wordItems([costly("A man went out", "A")], safe), []);
  equal(wordItems([costly("Go, a man went", "a")], safe).length, 1);
});
