import { useBibleView, versePath } from "@gutentype/challenge";
import { GutentypePaths } from "@gutentype/content";
import {
  asShown,
  bests,
  type FinishedChapter,
  keptStore,
  type Lever,
  type Mark,
  type WaysToType,
  waysToType,
  type WayToType,
  type WeekGoal,
} from "@gutentype/engine";
import { readProgress } from "@gutentype/read";
import { type ReactNode, useMemo } from "react";
import { Link } from "react-router";
import { type Coach } from "./coach.ts";
import { chapterText, countText } from "./format.ts";
import * as styles from "./Ways.module.less";
import { markText } from "./WeekGoal.tsx";
import * as work from "./Work.module.less";

/** The next chapter, for accuracy or for speed. The one pressed is the mark Read shows and remembers (ISC-203). */
export function TwoWays({
  coach: { view, lesson },
  goal,
}: {
  readonly coach: Pick<Coach, "view" | "lesson">;
  readonly goal: WeekGoal;
}): ReactNode {
  const { history, owner } = view;
  const { next } = useBibleView(readProgress, lesson.corpus.pack);
  const ways = useMemo(() => waysToType(history, goal), [history, goal]);
  const best = useMemo(() => bests(history)?.chapter ?? null, [history]);
  return (
    <Ways
      ways={ways}
      best={best}
      next={
        next && {
          name: `${next.book.name} ${next.chapter}`,
          path: versePath(next.book.id, next.chapter, next.verse),
        }
      }
      onChoose={(mark) => {
        keptStore.chooseMark(owner, mark);
      }}
    />
  );
}

export function Ways({
  ways,
  best,
  next,
  onChoose,
}: {
  readonly ways: WaysToType;
  readonly best: FinishedChapter | null;
  /** Null while it is not known, and once every verse is typed. */
  readonly next: { readonly name: string; readonly path: string } | null;
  readonly onChoose: (mark: Mark) => void;
}): ReactNode {
  return (
    <section className={styles.part} data-gt="two-ways">
      <h3>{next?.name ?? "The next chapter"}, two ways</h3>
      <ul className={styles.list}>
        {(["accuracy", "speed"] as const).map((lever) => {
          const way = ways[lever];
          const suggested = lever === ways.suggested;
          return (
            <li key={lever} data-gt="way-to-type" data-lever={lever}>
              <div className={styles.words}>
                <h4>
                  For {lever}
                  {suggested && (
                    <span className="gt-tag gt-tag--quiet">Suggested</span>
                  )}
                </h4>
                <p className={work.small}>
                  {wayText(lever, way.mark, best)} {worthText(way)}
                </p>
              </div>
              <Link
                className={suggested ? "gt-btn gt-btn--main" : "gt-btn"}
                to={next?.path ?? GutentypePaths.read}
                onClick={() => {
                  onChoose(way.mark);
                }}
              >
                Type for {lever}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function wayText(
  lever: Lever,
  mark: Mark,
  best: FinishedChapter | null,
): string {
  const text = markText(mark);
  const start = text[0].toUpperCase() + text.slice(1);
  if (lever === "accuracy") return `${start}, at any speed.`;
  // The mark is the best chapter's speed wherever there is one; it is only named where the two are the same number.
  return best && asShown("speed", best.speed) === asShown("speed", mark.at)
    ? `${start}, your best chapter (${chapterText(best)}).`
    : `${start}.`;
}

/** What holding the mark would do to the score. A mark under what the person types now would take from it. */
function worthText({ worth }: WayToType): string {
  if (worth == null) return "";
  const by = Math.round(worth);
  if (by < 0) {
    return `You type above that now: only just making it for 100 verses is ${countText(-by)} less on your score.`;
  }
  return `Kept up for 100 verses, that ${
    by === 0
      ? "leaves your score where it is"
      : `is ${countText(by)} more on your score`
  }.`;
}
