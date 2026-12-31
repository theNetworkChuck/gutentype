import { type Bests as BestsOf } from "@gutentype/engine";
import { type ReactNode } from "react";
import * as styles from "./Bests.module.less";
import {
  chapterText,
  countText,
  dayText,
  speedText,
  verseText,
} from "./format.ts";

/** A person's bests, each with its date (ISC-186). A run or a chapter there has not been yet is left out. */
export function Bests({
  bests: { verse, ten, hundred, chapter, clean },
  verses,
  today,
}: {
  readonly bests: BestsOf;
  /** In the whole history. */
  readonly verses: number;
  /** When the page was opened. */
  readonly today: number;
}): ReactNode {
  const day = (at: number) => dayText(at, today);
  return (
    <dl className={styles.bests} data-gt="bests">
      <Best
        name="Fastest verse"
        value={speedText(verse.speed)}
        note={
          <>
            {verseText(verse)}, <span>{day(verse.finishedAt)}</span>
          </>
        }
      />
      {ten != null && (
        <Best
          name="Fastest 10 in a row"
          value={speedText(ten.speed)}
          note={day(ten.last.finishedAt)}
        />
      )}
      {hundred != null && (
        <Best
          name="Fastest 100 in a row"
          value={speedText(hundred.speed)}
          note={day(hundred.last.finishedAt)}
        />
      )}
      {chapter != null && (
        <Best
          name="Fastest chapter"
          value={speedText(chapter.speed)}
          note={
            <>
              {chapterText(chapter)}, <span>{day(chapter.finishedAt)}</span>
            </>
          }
        />
      )}
      <Best
        name="Verses with no miss"
        value={countText(clean.verses)}
        note={
          clean.last == null ? (
            `of ${countText(verses)}`
          ) : (
            <>
              of {countText(verses)},{" "}
              <span>
                best run {countText(clean.longest)},{" "}
                {day(clean.last.finishedAt)}
              </span>
            </>
          )
        }
      />
    </dl>
  );
}

function Best({
  name,
  value,
  note,
}: {
  readonly name: string;
  readonly value: string;
  readonly note: ReactNode;
}): ReactNode {
  return (
    <div>
      <dt>{name}</dt>
      <dd>
        {value}
        <small>{note}</small>
      </dd>
    </div>
  );
}
