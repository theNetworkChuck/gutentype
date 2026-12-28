import {
  type BibleView,
  challengeCopy,
  type ChapterCount,
} from "@gutentype/challenge";
import {
  activePack,
  type BookInfo,
  type BookText,
  loadBook,
  Pack,
  translationLabel,
} from "@gutentype/content";
import { type Frame, Sym, type SymName } from "@gutentype/ink";
import { useSettings } from "@keybr/settings";
import { clsx } from "clsx";
import { type ReactNode, useEffect, useState } from "react";
import { readCopy } from "../copy.ts";
import { rowsOf, type VerseRow } from "../progress/rows.ts";
import { readProgress } from "../progress/store.ts";
import * as styles from "../Read.module.less";

export function usePack(): Pack {
  const { settings } = useSettings();
  return activePack(settings);
}

/** A book's rows from every translation; a page that shows them follows them with `useBibleView`. */
export function bookRows(bookId: string): VerseRow[] {
  return [...Pack.ALL].flatMap((pack) =>
    rowsOf(readProgress.view(pack.id).rows, pack, bookId),
  );
}

/** True until the rows of every translation are read. */
export const rowsLoading = (): boolean =>
  [...Pack.ALL].some(({ id }) => readProgress.view(id).loading);

/**
 * Where a chapter the counter has as finished was typed, when the active translation does not have all of it: a line for
 * its page and a mark for the book's page. Null for any other chapter. Takes the book's rows as `bookRows` gives them.
 */
export function typedElsewhere(
  typedRows: readonly VerseRow[],
  pack: Pack,
  info: BookInfo,
  { chapter, typed, total }: ChapterCount,
): { readonly line: string; readonly mark: string } | null {
  if (typed < total) return null;
  const rows = typedRows.filter(
    (row) =>
      row.chapter === chapter && !pack.isOmitted(info.id, chapter, row.verse),
  );
  const has = ({ id }: Pack) => rows.filter((row) => row.pack === id).length;
  if (has(pack) >= total) return null;
  const name = readCopy.chapterTitle(info.name, chapter);
  const whole = [...Pack.ALL].find((pack) => has(pack) >= total);
  return whole != null
    ? {
        line: readCopy.chapterTypedIn(name, translationLabel(whole)),
        mark: readCopy.doneIn([whole.info.short]),
      }
    : {
        line: readCopy.chapterTypedAcross(name),
        mark: readCopy.doneIn(
          [...Pack.ALL].filter(has).map(({ info }) => info.short),
        ),
      };
}

export type MarkState = "done" | "partial" | "none";

export function markState(typed: number, total: number): MarkState {
  return typed >= total && total > 0 ? "done" : typed > 0 ? "partial" : "none";
}

export function kitState(state: MarkState): Frame {
  return state === "done" ? "done" : state === "partial" ? "work" : "new";
}

export function stateSym(state: MarkState): SymName {
  return state === "done" ? "tick" : state === "partial" ? "half" : "ring";
}

export function StateLegend(): ReactNode {
  return (
    <ul className="gt-legend">
      <li>
        <Sym name="tick" />
        finished
      </li>
      <li>
        <Sym name="half" />
        in progress
      </li>
      <li>
        <Sym name="ring" />
        not started
      </li>
    </ul>
  );
}

/** The whole-Bible counter as one line of words, for the band of a book or a chapter; nothing until it is counted. */
export function BibleStanding({
  view,
}: {
  readonly view: BibleView;
}): ReactNode {
  const { typed, total } = view.count;
  return view.pending ? null : (
    <span data-gt="bible-standing" data-typed={typed} data-total={total}>
      {challengeCopy.standing(typed, total)}
    </span>
  );
}

export function Page({
  children,
}: {
  readonly children: ReactNode;
}): ReactNode {
  return (
    <div
      className={clsx("gt-wrap gt-main gt-stack", styles.page)}
      data-gt="read"
    >
      {children}
    </div>
  );
}

export type BookState =
  | { readonly state: "loading" }
  | { readonly state: "failed" }
  | { readonly state: "ready"; readonly book: BookText };

/** One book's text, loaded as its own chunk. */
export function useBookText(pack: Pack, bookId: string): BookState {
  const [state, setState] = useState<BookState & { key: string }>({
    state: "loading",
    key: "",
  });
  const key = `${pack.id}/${bookId}`;
  useEffect(() => {
    let live = true;
    loadBook(pack, bookId).then(
      (book) => {
        if (live) setState({ state: "ready", book, key });
      },
      () => {
        if (live) setState({ state: "failed", key });
      },
    );
    return () => {
      live = false;
    };
  }, [pack, bookId, key]);
  return state.key === key ? state : { state: "loading" };
}
