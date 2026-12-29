#!/usr/bin/env bun
/**
 * ISC-173. Run with bun packages/gutentype-tools/lib/engine-sim.ts.
 * Feed two sources of text to the same exam. Only keysToClose decides
 * when a spot closes, including the cost of correcting mistakes.
 */
import { loadVerseIndex, Pack } from "@gutentype/content";
import {
  type ExamResult,
  keysToClose,
  lesson,
  type SentencePattern,
  sentencePatterns,
  type Spot,
  spotId,
  spotName,
  type WeakSpot,
} from "@gutentype/engine";
import { LessonKeys, lessonProps, Target } from "@keybr/lesson";
import { LCG } from "@keybr/rand";
import { makeKeyStatsMap } from "@keybr/result";
import { Settings } from "@keybr/settings";
import { scriptureLesson } from "./learn-sim.ts";

// All letters and patterns, common words the guided generator also supplies,
// both symbol groups and an individual punctuation key.
const plants: Spot[] = [
  ...[..."abcdefghijklmnopqrstuvwxyz"].map((value) => ({
    level: "letter" as const,
    value,
  })),
  ...["the", "and", "that"].map((value) => ({ level: "word" as const, value })),
  ...Object.keys(sentencePatterns).map((value) => ({
    level: "pattern" as const,
    value: value as SentencePattern,
  })),
  ...["capitals", "punctuation", ","].map((value) => ({
    level: "symbol" as const,
    value,
  })),
];

// A named target for the lesson API, independent of the Read detector.
// The measures supply the reason only. They never drive the exam.
export function plantedSpot(spot: Spot): WeakSpot {
  const now = { speed: 140, missRate: 0.18, samples: 40 };
  return {
    spot,
    name: spotName(spot),
    then: now,
    now,
    average: { speed: 250, missRate: 0.02, samples: 600 },
    closed: false,
    closedAt: null,
  };
}

type Trial = {
  spot: Spot;
  seed: number;
  engine: ExamResult;
  guided: ExamResult;
};

export async function compareLessons(pack: Pack): Promise<Trial[]> {
  const index = await loadVerseIndex(pack);
  // The actual beginner generator at the hand-off, with the whole alphabet.
  // Defaults would never supply capitals or punctuation. Enable both.
  const settings = new Settings()
    .set(lessonProps.capitals, 0.2)
    .set(lessonProps.punctuators, 0.2);
  const guided = await scriptureLesson(pack, settings);
  const stats = makeKeyStatsMap(guided.letters, []);
  const trials: Trial[] = [];
  for (const spot of plants) {
    const weak = plantedSpot(spot);
    const keys = LessonKeys.includeAll(stats, new Target(settings));
    // Give the drill its own best case: focus the exact planted letter.
    if (spot.level === "letter") {
      keys.focus(keys.find(spot.value.codePointAt(0)!)!.letter);
    }
    for (const seed of [1, 2, 3, 4, 5]) {
      const exam = { seed, weakness: { spot } };
      const draw = LCG(seed);
      const drill = LCG(seed);
      trials.push({
        spot,
        seed,
        engine: keysToClose(
          exam,
          () => lesson(index, weak, draw)?.verses.map((v) => v.text) ?? null,
        ),
        guided: keysToClose(exam, () => guided.generate(keys, drill)),
      });
    }
  }
  return trials;
}

if (import.meta.main) {
  console.log("pack,spot,seed,engineKeys,guidedKeys,engineClosed,guidedClosed");
  for (const pack of [Pack.BSB, Pack.KJV]) {
    for (const { spot, seed, engine, guided } of await compareLessons(pack)) {
      console.log(
        [
          pack.id,
          JSON.stringify(spotId(spot)),
          seed,
          engine.keys,
          guided.keys,
          engine.closed,
          guided.closed,
        ].join(","),
      );
    }
  }
}
