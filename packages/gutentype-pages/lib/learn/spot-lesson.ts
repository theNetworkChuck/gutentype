import {
  type Spot,
  spotId,
  type VerseIndex,
  type WeakSpot,
} from "@gutentype/engine";

/** The lesson for one weak spot has an address of its own on Learn, so Back leaves it and a reload keeps it. */
export const lessonParam = "lesson";

export const lessonAddress = (spot: Spot) => ({
  search: `?${new URLSearchParams({ [lessonParam]: spotId(spot) })}`,
});

/** Learn itself. */
export const learnAddress = { search: "" };

const versesInLesson = 4;

/** Whether the pack has verses enough for it. Until the index is here, it is taken to. */
export const hasLesson = (
  index: VerseIndex | null,
  { spot }: WeakSpot,
): boolean =>
  index == null || (index.bySpot[spotId(spot)]?.length ?? 0) >= versesInLesson;
