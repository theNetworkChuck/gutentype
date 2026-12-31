import {
  type ChapterLocation,
  type FinishedChapter,
  type Typing,
} from "./history.ts";

export const chapterKey = ({ pack, book, chapter }: ChapterLocation) =>
  `${pack}/${book}/${chapter}`;

/** A chapter as these typings have it, one for each of its verses. */
export function chapterFrom(
  latest: ReadonlyMap<number, Typing>,
): FinishedChapter {
  const typings = [...latest.values()].sort((a, b) => a.verse - b.verse);
  let speed = 0;
  let accuracy = 0;
  let missed: number | null = 0;
  let last = typings[0];
  for (const typing of typings) {
    speed += typing.speed;
    accuracy += typing.accuracy;
    missed =
      missed == null || typing.missed == null ? null : missed + typing.missed;
    if (typing.index > last.index) last = typing;
  }
  const { pack, book, chapter, finishedAt, index: end } = last;
  return {
    ...{ pack, book, chapter, typings, finishedAt, end, missed },
    speed: speed / typings.length,
    accuracy: accuracy / typings.length,
  };
}
