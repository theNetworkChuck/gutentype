import { GutentypePaths, learnKeysPath, type Pack } from "@gutentype/content";
import {
  type ChapterLocation,
  type Drill,
  type DrillBlocklist,
  type DrillRequest,
  type History,
  type HistoryView,
  makeDrill,
} from "@gutentype/engine";
import { type ScriptureLesson } from "@gutentype/lesson";
import { type ReactNode } from "react";
import { Link } from "react-router";
import * as styles from "./Work.module.less";

/* What the rows "What to work on" and "Ways to improve" share. */

/** Whether any typing has its keystrokes in this browser. Only those can say which keys cost time (ISC-192). */
export const hasKeystrokes = ({ typings, withoutRecord }: History): boolean =>
  typings.length > withoutRecord;

/** Not everything has answered yet, so a page must not say that something is missing. */
export const stillReading = ({
  pending,
  complete,
  failed,
}: HistoryView): boolean => pending || (!complete && !failed);

/** In place of every number that only keystrokes can give, where this browser holds none (ISC-192). */
export function NoKeystrokes({
  owner,
}: {
  readonly owner: string | null;
}): ReactNode {
  return (
    <p className={styles.plain} data-gt="no-keystrokes">
      This browser holds no keystrokes of yours, so it cannot say which keys
      cost you time. Type a verse in Read to start, or{" "}
      {owner == null ? (
        <Link to={GutentypePaths.account}>
          sign in to bring the ones your account keeps
        </Link>
      ) : (
        <Link to={learnKeysPath}>see whether your account keeps them</Link>
      )}
      .
    </p>
  );
}

/** The chapter typed last in a translation. */
export function lastChapter(
  { typings }: History,
  { id }: Pack,
): ChapterLocation | null {
  const last = typings.findLast(({ pack }) => pack === id);
  return (
    (last && { pack: last.pack, book: last.book, chapter: last.chapter }) ??
    null
  );
}

/** Drills in the translation being read, or null where there is nothing for one. */
export function drillMaker(
  history: History,
  { corpus: { pack, blocklist, divineNames } }: ScriptureLesson,
): (request: DrillRequest) => Drill | null {
  const blocked: DrillBlocklist = {
    pack: pack.id,
    blocklist: [...blocklist],
    divineNames: [...divineNames],
  };
  return (request) => makeDrill(request, history, blocked);
}

const offered = new WeakMap<
  History,
  { readonly lesson: ScriptureLesson; readonly drills: readonly Drill[] }
>();

/**
 * The drills to choose from: the words of the chapter typed last, a clean verse and a faster one. Worked out once for a
 * history, for the closed line that counts them and the list that shows them.
 */
export function drillsOffered(
  history: History,
  lesson: ScriptureLesson,
): readonly Drill[] {
  let found = offered.get(history);
  if (found?.lesson !== lesson) {
    const last = lastChapter(history, lesson.corpus.pack);
    const requests: DrillRequest[] = [{ kind: "clean" }, { kind: "fast" }];
    if (last) requests.unshift({ kind: "words", ...last });
    const drills = requests
      .map(drillMaker(history, lesson))
      .filter((drill) => drill != null);
    found = { lesson, drills };
    offered.set(history, found);
  }
  return found.drills;
}
