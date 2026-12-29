/** What the hand-off tests of Learn share (ISC-156). */
import { typeLesson, type Typist } from "@gutentype/tools/lib/learn-sim.ts";
import { type Lesson } from "@keybr/lesson";
import { LCG } from "@keybr/rand";
import { type Result } from "@keybr/result";

/** 120 characters a minute on every key, under Keybr's target of 175. */
const slowTypist: Typist = {
  name: "slow, 5% errors",
  errorRate: 0.05,
  msPerKey: () => 60_000 / 120,
};

/** Whole verses typed well under the target speed, after the results a person already has. */
export function typeSlower(
  lesson: Lesson,
  verses: readonly { readonly text: string }[],
  after: readonly Result[],
): Result[] {
  const practiced = new Map<number, number>();
  const rng = LCG(9);
  let now = after[after.length - 1].timeStamp;
  return verses.map(({ text }) => {
    const result = typeLesson(
      text,
      lesson.settings,
      slowTypist,
      practiced,
      rng,
      now + 5000,
    );
    now = result.timeStamp;
    return result;
  });
}
