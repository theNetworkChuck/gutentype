import { deepStrictEqual, equal, ok } from "node:assert/strict";
import { test } from "node:test";
import { loadVerseIndex, Pack } from "@gutentype/content";
import { keysStore, lesson, makeTypist, spotLevels } from "@gutentype/engine";
import {
  compareLessons,
  plantedSpot,
} from "@gutentype/tools/lib/engine-sim.ts";
import { keyboardProps } from "@keybr/keyboard";
import { lessonProps } from "@keybr/lesson";
import { LCG } from "@keybr/rand";
import { Result } from "@keybr/result";
import { Settings } from "@keybr/settings";
import { makeStats, TextInput, toTextInputSettings } from "@keybr/textinput";
import { read } from "./read-lane.ts";

const { countBible } = await import("@gutentype/challenge");

for (const pack of [Pack.BSB, Pack.KJV]) {
  test(`${pack.id}: ISC-173, keys to closure on the same seeded typists`, async () => {
    const trials = await compareLessons(pack);
    const targets = { letter: 26, word: 3, pattern: 5, symbol: 3 };
    for (const level of Object.keys(
      spotLevels,
    ) as (keyof typeof spotLevels)[]) {
      const group = trials.filter((t) => t.spot.level === level);
      equal(new Set(group.map((t) => t.spot.value)).size, targets[level]);
      equal(group.length, targets[level] * 5);
      let engine = 0,
        guided = 0;
      for (const trial of group) {
        const label = `${level} ${trial.spot.value}, seed ${trial.seed}`;
        // A capped run on either side is never counted as a win.
        ok(trial.engine.closed, "engine did not close " + label);
        ok(trial.guided.closed, "guided did not close " + label);
        engine += trial.engine.keys;
        guided += trial.guided.keys;
      }
      console.log(
        pack.id,
        level,
        group.length,
        "pairs, engine",
        engine,
        "guided",
        guided,
      );
      if (level !== "letter") ok(engine < guided, level);
    }
  });

  test(`${pack.id}: ISC-155, 50 completed engine lessons add no Read rows or Bible progress`, async (t) => {
    const { readProgress } = read;
    await readProgress.load(pack.id);
    await keysStore.load();
    const local = new read.IdbReadRows();
    const snapshot = async () => {
      await readProgress.settled();
      await keysStore.settled();
      const rows = [...readProgress.rows(pack.id)];
      return {
        rows,
        stored: await local.read(pack.id),
        typed: countBible(rows, pack).typed,
        keys: keysStore.getSnapshot().records,
      };
    };
    const before = structuredClone(await snapshot());
    const record = t.mock.method(readProgress, "record");
    const keys = t.mock.method(keysStore, "record");
    const index = await loadVerseIndex(pack);
    const random = LCG(155);
    const typist = makeTypist({ seed: 155, missRate: 0 });
    const settings = new Settings();
    const weak = plantedSpot({ level: "word", value: "and" });
    let timeStamp = 1;
    for (let n = 0; n < 50; n++) {
      const next = lesson(index, weak, random);
      ok(next);
      const text = next.verses.map((v) => v.text).join(" ");
      const input = new TextInput(text, toTextInputSettings(settings));
      for (const { expected, ms } of typist.type(text)) {
        timeStamp += ms;
        input.onInput({
          inputType: "appendChar",
          timeStamp,
          codePoint: expected.codePointAt(0)!,
          timeToType: ms,
        });
      }
      ok(input.completed);
      const result = Result.fromStats(
        settings.get(keyboardProps.layout),
        settings.get(lessonProps.type).textType,
        timeStamp,
        makeStats(input.steps),
      );
      ok(result.validate());
    }
    equal(record.mock.callCount(), 0);
    equal(keys.mock.callCount(), 0);
    deepStrictEqual(await snapshot(), before);
  });
}
