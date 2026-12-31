import { type FinishedChapter } from "@gutentype/engine";
import { type ReactNode, useState } from "react";
import * as styles from "./ChaptersTable.module.less";
import {
  chapterText,
  countText,
  dayText,
  percentText,
  speedText,
} from "./format.ts";

const heads = ["Finished", "Words a minute", "Keys right", "Missed keys"];

/**
 * Every finished chapter in numbers, newest first (ISC-187). Closed until it is asked for, and drawn only then: there
 * can be 1,189 of them. Before the first finished chapter there is no table.
 */
export function ChaptersTable({
  chapters,
  today,
}: {
  /** In the order they were finished. */
  readonly chapters: readonly FinishedChapter[];
  /** When the page was opened. */
  readonly today: number;
}): ReactNode {
  const [open, setOpen] = useState(false);
  if (chapters.length === 0) return null;
  return (
    <details className={styles.more} open={open} data-gt="chapters">
      <summary
        onClick={(event) => {
          event.preventDefault();
          setOpen(!open);
        }}
      >
        Every chapter in numbers
      </summary>
      {open && (
        <table className={styles.chapters}>
          <thead>
            <tr>
              <th scope="col">Chapter</th>
              {heads.map((head) => (
                <th key={head} scope="col">
                  {head}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...chapters].reverse().map((chapter) => (
              <tr key={chapter.end}>
                <th scope="row">{chapterText(chapter)}</th>
                {[
                  dayText(chapter.finishedAt, today),
                  speedText(chapter.speed),
                  percentText(chapter.accuracy),
                  chapter.missed == null
                    ? "not known"
                    : countText(chapter.missed),
                ].map((text, i) => (
                  <td key={heads[i]} data-of={heads[i]}>
                    {text}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </details>
  );
}
