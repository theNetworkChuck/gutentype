import { deepStrictEqual, equal, ok } from "node:assert/strict";
import { test } from "node:test";
import { loadBook, Pack } from "@gutentype/content";
import {
  compactVerse,
  expandVerse,
  makeTypist,
  recordVerse,
  replay,
} from "@gutentype/engine";
import { read } from "./read-lane.ts";

for (const pack of [Pack.BSB, Pack.KJV]) {
  test(`${pack.id}: compact replay equals 100 finished Read rows exactly, including corrections`, async () => {
    const typist = makeTypist({ seed: 148, missRate: 0.08 });
    const { chapters } = await loadBook(pack, "john");
    let misses = 0;
    let count = 0;
    for (const [c, verses] of chapters.entries()) {
      for (const [v, text] of verses.entries()) {
        if (!text || count >= 100) continue;
        const ref = {
          pack: pack.id,
          book: "john",
          chapter: c + 1,
          verse: v + 1,
        };
        const session = new read.VerseSession(ref, text);
        const keys = typist.type(text);
        const wrong = new Map<number, string>();
        let at = 10.25;
        const press = (char: string, timeStamp: number) =>
          session.onInput({
            type: "input",
            inputType: "appendChar",
            timeStamp,
            codePoint: char.codePointAt(0)!,
            timeToType: 0,
          });
        for (const [i, key] of keys.entries()) {
          at += key.ms;
          if (key.wrong != null) {
            wrong.set(i, key.wrong);
            press(key.wrong, at - 1);
            misses++;
          }
          press(key.expected, at);
        }
        const row = session.row;
        ok(row);
        const record = recordVerse(
          row,
          count % 2 === 0,
          text,
          session.textInput.steps,
          wrong,
        );
        const saved = JSON.stringify(compactVerse(record));
        const restored = expandVerse(JSON.parse(saved));
        deepStrictEqual(restored.keys, keys);
        const stats = replay(restored);
        equal(stats.speed, row.speed);
        equal(stats.accuracy, row.accuracy);
        equal(stats.errors, wrong.size);
        equal(restored.finishedAt, row.ts);
        count++;
      }
    }
    equal(count, 100);
    ok(misses > 0);
  });
}
