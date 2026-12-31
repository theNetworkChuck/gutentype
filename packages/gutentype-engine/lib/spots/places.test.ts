import { deepStrictEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import { makeTypist } from "../typist.ts";
import { type Spot, spotId } from "./catalogue.ts";
import { occurrences, spotPlaces } from "./places.ts";
import { reading } from "./reading.ts";

const text = "“Go,” he said. ‘The king’s men, HE said.’ Then Theo went.";

const found = (spot: Spot, from = text) =>
  occurrences(from, spot).map(([start, end]) => from.slice(start, end));

test("every place a spot comes in a verse is found, and only those", () => {
  deepStrictEqual(found({ level: "letter", value: "g" }), ["G", "g"]);
  deepStrictEqual(found({ level: "word", value: "he" }), ["he", "HE"]);
  deepStrictEqual(found({ level: "word", value: "king's" }), ["king’s"]);
  deepStrictEqual(found({ level: "word", value: "king" }), []);
  deepStrictEqual(found({ level: "symbol", value: "T" }), ["T", "T", "T"]);
  deepStrictEqual(found({ level: "symbol", value: "." }), [".", ".", "."]);
  equal(found({ level: "symbol", value: "capitals" }).join(""), "GTHETT");
  equal(
    found({ level: "symbol", value: "punctuation" }).join(""),
    "“,”.‘’,.’.",
  );
  equal(
    found({ level: "pattern", value: "word-start" }).join(""),
    "GhsTkmHsTTw",
  );
  deepStrictEqual(found({ level: "pattern", value: "after-comma" }), [
    ",”",
    ", ",
  ]);
  deepStrictEqual(found({ level: "pattern", value: "after-period" }), [
    "T",
    "T",
  ]);
  equal(found({ level: "pattern", value: "quote-marks" }).join(""), "“”‘’");
  // Where they are, and not only what they are.
  deepStrictEqual(occurrences("he and He", { level: "word", value: "he" }), [
    [0, 2],
    [7, 9],
  ]);
});

test("the last third of a long verse is one place", () => {
  const spot: Spot = { level: "pattern", value: "last-third" };
  const long = "a".repeat(80) + "b".repeat(41);
  deepStrictEqual(found(spot, long), ["b".repeat(41)]);
  deepStrictEqual(found(spot, "a".repeat(119)), []);
});

test("a drill's places are the ones the spots are counted at", () => {
  const verse = `${text} “I don’t,” said Ω. ${"So it is, and it was. ".repeat(4)}`;
  const { groups, keys } = reading(
    makeTypist({ seed: 1 }).verse(
      { pack: "bsb", book: "acts", chapter: 13, verse: 1 },
      verse,
      1,
    ),
  );
  equal(keys.length, [...verse].length);
  for (const [id, { spot, positions, places }] of groups) {
    equal(spotId(spot), id);
    const spans = spotPlaces(verse, spot);
    if (spot.value !== "last-third") equal(places, spans.length, id);
    // The span after a comma shows the comma, which is not the key that counts.
    const from = spot.value === "after-comma" ? 1 : 0;
    deepStrictEqual(
      positions,
      spans.flatMap(([start, end]) =>
        Array.from({ length: end - start - from }, (_, i) => start + from + i),
      ),
      id,
    );
  }
  equal(groups.has("pattern:last-third"), true);
});
