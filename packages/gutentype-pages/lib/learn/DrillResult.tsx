import { useBibleView, versePath } from "@gutentype/challenge";
import { GutentypePaths, type Pack } from "@gutentype/content";
import {
  asShown,
  cleanRuns,
  type DrillRequest,
  type DrillResult as KeptDrill,
  type DrillResultItem,
  mostRounds,
  spotName,
  type VerseLocation,
} from "@gutentype/engine";
import { Sym } from "@gutentype/ink";
import { readProgress } from "@gutentype/read";
import { clsx } from "clsx";
import { type ReactNode } from "react";
import { Link } from "react-router";
import * as styles from "./Drill.module.less";
import {
  chapterText,
  dayText,
  type Direction,
  directionOf,
  plural,
  speedText,
  verseText,
} from "./format.ts";
import { WayMark } from "./WayMark.tsx";

/** What the drill is of, in the words Learn has for it. A verse drill is named by its verse, on its page. */
export function drillTitle(request: DrillRequest): string {
  switch (request.kind) {
    case "words":
      return `The words that cost you most in ${chapterText(request)}`;
    case "spot":
      return spotName(request.spot);
    case "clean":
      return "A clean verse";
    case "fast":
      return "A faster verse";
  }
}

/** What the things in a drill of words are called: `word`, or `phrase` where a part of one is marked. */
export const drillNoun = ({ kind }: DrillRequest): string =>
  kind === "words" ? "word" : "phrase";

/** What one of them is called: a word by itself. The places of one spot are all the same few keys, so by their verses. */
export const itemName = (
  { kind }: DrillRequest,
  item: VerseLocation & { readonly word: string | null },
): string => (kind === "words" ? (item.word ?? "") : verseText(item));

/** The same inside a sentence. */
export const itemInWords = (
  request: DrillRequest,
  item: Parameters<typeof itemName>[1],
): string =>
  request.kind === "words"
    ? `“${itemName(request, item)}”`
    : itemName(request, item);

/** `2`, and `0.4` where it is a mean of several typings. */
export const missesText = (misses: number): string =>
  String(Math.round(misses * 10) / 10);

export type DrillChange = {
  readonly direction: Direction;
  readonly words: string;
};

/** The speed's change, of the two numbers as the page shows them. */
export function speedChange(before: number, now: number): DrillChange {
  const direction = directionOf(
    asShown("speed", now) - asShown("speed", before),
  );
  return {
    direction,
    words: { up: "faster", down: "slower", same: "as fast" }[direction],
  };
}

/** Fewer misses is up, as everywhere in the coach: the shape says better or worse, the words say what. */
export function missesChange(before: number, now: number): DrillChange {
  const direction = directionOf(
    Number(missesText(before)) - Number(missesText(now)),
  );
  return {
    direction,
    words: { up: "fewer misses", down: "more misses", same: "as many misses" }[
      direction
    ],
  };
}

/** A finished drill of words or places, as it was kept: also after a reload (ISC-199). */
export function DrillResult({
  result,
  pack,
  onAgain,
}: {
  readonly result: KeptDrill;
  /** The translation he reads in, for the next chapter. */
  readonly pack: Pack;
  readonly onAgain: () => void;
}): ReactNode {
  const { items, passed, request, at } = result;
  const noun = drillNoun(request);
  const count = items.filter((item) => item.passed).length;
  return (
    <section
      className={clsx("gt-chapter", styles.result)}
      data-gt="drill-result"
      data-passed={passed}
      role="status"
    >
      <h2 className={styles.top}>
        <Sym name={passed ? "tick" : "half"} />
        {passed
          ? `Passed. ${items.length > 1 ? "All " : ""}${plural(items.length, noun)}.`
          : `${count} of ${plural(items.length, noun)} passed.`}
      </h2>
      <p className={styles.plain}>
        {passed
          ? `${items.length > 1 ? "Each one clean" : "Clean"} ${cleanRuns} times in a row, on ${dayText(at)}.`
          : `The rest did not come clean ${cleanRuns} times in a row within ${mostRounds} rounds on ${dayText(at)}. They can wait for another day.`}
      </p>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">{noun === "word" ? "Word" : "In"}</th>
            <th scope="col">Words a minute</th>
            <th scope="col">Misses</th>
            <th scope="col">
              <span className="gt-sr">Change</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, i) => (
            <Row key={i} name={itemName(request, item)} item={item} />
          ))}
        </tbody>
      </table>
      <div className={styles.actions}>
        <NextChapter pack={pack} main={true} />
        <button type="button" className="gt-btn gt-btn--lg" onClick={onAgain}>
          {items.length > 1 ? "Drill them again" : "Drill it again"}
        </button>
        <Link className="gt-btn gt-btn--lg" to={GutentypePaths.learn}>
          Back to Learn
        </Link>
      </div>
    </section>
  );
}

function Row({
  name,
  item: { before, drilled, passed },
}: {
  readonly name: string;
  readonly item: DrillResultItem;
}): ReactNode {
  if (drilled == null) {
    // The drill is finished, so it was typed, and no round of it could be timed.
    return (
      <tr>
        <th scope="row">{name}</th>
        <td>
          {speedText(before.speed)}{" "}
          <span className={styles.whole}>a minute before</span>
        </td>
        <td>
          {missesText(before.misses)}{" "}
          <span className={styles.whole}>misses before</span>
        </td>
        <td>
          <WayMark direction="same">
            {passed ? "clean, but not timed" : "not timed, not passed"}
          </WayMark>
        </td>
      </tr>
    );
  }
  const { direction, words } = speedChange(before.speed, drilled.speed);
  return (
    <tr>
      <th scope="row">{name}</th>
      <td>
        <ThenNow
          then={speedText(before.speed)}
          now={speedText(drilled.speed)}
        />{" "}
        <span className={clsx("gt-only-phone", styles.whole)}>a minute</span>
      </td>
      <td>
        <ThenNow
          then={missesText(before.misses)}
          now={missesText(drilled.misses)}
        />{" "}
        <span className={styles.whole}>misses</span>
      </td>
      <td>
        <WayMark direction={direction}>
          {passed
            ? words === "slower"
              ? "slower, but clean"
              : words
            : `${words}, not passed`}
        </WayMark>
      </td>
    </tr>
  );
}

function ThenNow({
  then,
  now,
}: {
  readonly then: string;
  readonly now: string;
}): ReactNode {
  return (
    <span className={styles.thenNow}>
      <span className="gt-sr">was </span>
      {then}
      <Sym name="right" />
      <span className="gt-sr"> now </span>
      <b>{now}</b>
    </span>
  );
}

/** Where Read goes on: its books where that cannot be told, and nothing when the whole Bible is typed. */
export function NextChapter({
  pack,
  main,
}: {
  readonly pack: Pack;
  readonly main: boolean;
}): ReactNode {
  const { next, failed } = useBibleView(readProgress, pack);
  if (next == null && !failed) return null;
  return (
    <Link
      className={clsx("gt-btn", main && "gt-btn--main gt-btn--lg")}
      to={
        next != null
          ? versePath(next.book.id, next.chapter, next.verse)
          : GutentypePaths.read
      }
      data-gt="drill-next"
    >
      {next != null
        ? `Go on to ${next.book.name} ${next.chapter}`
        : "Go on in Read"}
    </Link>
  );
}
