import { deepStrictEqual, equal, ok } from "node:assert/strict";
import { test } from "node:test";
import { loadBook, Pack } from "@gutentype/content";
import {
  compactVerse,
  expandVerse,
  makeTypist,
  replay,
} from "@gutentype/engine";
import { read } from "./read-lane.ts";

const ref = { pack: "bsb", book: "john", chapter: 1, verse: 1 };
type Session = InstanceType<typeof read.VerseSession>;
function press(session: Session, char: string, timeStamp: number) {
  return session.onInput({
    type: "input",
    inputType:
      char === "\b"
        ? "clearChar"
        : char === "\u0017"
          ? "clearWord"
          : "appendChar",
    codePoint: char.codePointAt(0)!,
    timeStamp,
    timeToType: 0,
  });
}

for (const pack of [Pack.BSB, Pack.KJV]) {
  test(`ISC-148: ${pack.id} captures 100 real verses without a test-supplied error map`, async (t) => {
    const typist = makeTypist({ seed: 148, missRate: 0.08 });
    const { chapters } = await loadBook(pack, "john");
    let misses = 0;
    let count = 0;
    for (const [c, verses] of chapters.entries()) {
      for (const [v, text] of verses.entries()) {
        if (!text || count >= 100) continue;
        const location = {
          pack: pack.id,
          book: "john",
          chapter: c + 1,
          verse: v + 1,
        };
        const session = new read.VerseSession(location, text);
        const keys = typist.type(text);
        let at = 0.25;
        for (const [index, key] of keys.entries()) {
          at += key.ms;
          if (key.wrong != null) {
            equal(press(session, key.wrong, at - 1).record, null);
            misses++;
          }
          const { row, record } = press(session, key.expected, at);
          if (index < keys.length - 1) {
            equal(record, null);
            continue;
          }
          ok(row && record);
          const restored = expandVerse(
            JSON.parse(JSON.stringify(compactVerse(record))),
          );
          deepStrictEqual(restored, {
            ...location,
            finishedAt: row.ts,
            touch: false,
            keys,
          });
          const { speed, accuracy } = replay(restored);
          equal(speed, row.speed);
          equal(accuracy, row.accuracy);
          equal(press(session, "x", at + 10).record, null);
          count++;
        }
      }
    }
    equal(count, 100);
    ok(misses > 0);
    t.diagnostic(`${count} rows, ${misses} wrong keys`);
  });
}

function finish(text: string, input: string) {
  const session = new read.VerseSession(ref, text);
  const result = [...input]
    .map((ch, index) => press(session, ch, 1 + index * 83.3))
    .at(-1)!;
  ok(result.row && result.record);
  const stats = replay(result.record);
  equal(stats.speed, result.row.speed);
  equal(stats.accuracy, result.row.accuracy);
  return result.record;
}

test("ISC-148: keep the first wrong key only, preserve normalized spelling and fractional timing", () => {
  const verse = finish("“Hi”", '"xzHi"');
  deepStrictEqual(verse.keys, [
    { expected: "“", ms: 0 },
    { expected: "H", ms: 250, wrong: "x" },
    { expected: "i", ms: 83 },
    { expected: "”", ms: 84 },
  ]);
  equal(verse.touch, false);
});

test("ISC-148: sample the primary pointer once, on the last input", (t) => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "matchMedia");
  const queries: string[] = [];
  Object.defineProperty(globalThis, "matchMedia", {
    configurable: true,
    value: (query: string) => {
      queries.push(query);
      return { matches: true };
    },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "matchMedia", previous);
    else Reflect.deleteProperty(globalThis, "matchMedia");
  });
  const session = new read.VerseSession(ref, "abc");
  press(session, "a", 1);
  press(session, "b", 81);
  deepStrictEqual(queries, []);
  equal(press(session, "c", 161).record?.touch, true);
  equal(press(session, "d", 241).record, null);
  deepStrictEqual(queries, ["(hover: none) and (pointer: coarse)"]);
});

test("ISC-148: skips and deletions do not invent wrong letters and clearing a word discards its old misses", () => {
  const wrong = (text: string, input: string) =>
    finish(text, input).keys.map((key) => key.wrong);
  deepStrictEqual(wrong("abc d", "a d"), [
    undefined,
    null,
    null,
    undefined,
    undefined,
  ]);
  deepStrictEqual(wrong("abcd", "bcd"), [
    null,
    undefined,
    undefined,
    undefined,
  ]);
  deepStrictEqual(wrong("abcd", "xbcd"), [
    "x",
    undefined,
    undefined,
    undefined,
  ]);
  deepStrictEqual(wrong("ab", "a\bb"), [undefined, null]);
  deepStrictEqual(wrong("abc", "xab\u0017yabc"), ["y", undefined, undefined]);
});
