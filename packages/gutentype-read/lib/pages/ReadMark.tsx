import {
  type HistoryView,
  keptStore,
  type Lever,
  type Mark,
  meets,
  type Pair,
  waysToType,
  weekGoal,
  weekOf,
} from "@gutentype/engine";
import { Sym, TwoWay } from "@gutentype/ink";
import {
  type MouseEvent,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useRef,
  useSyncExternalStore,
} from "react";
import { markText } from "../copy.ts";
import * as styles from "../Read.module.less";

/**
 * The mark this browser remembers for the page's owner, or null while none is chosen, and what chooses the other lever.
 * A mark keeps the number it was chosen with, so it does not move while a chapter is typed.
 */
export function useMark(
  view: HistoryView,
): readonly [mark: Mark | null, choose: (lever: Lever) => void] {
  const { owner, pending } = view;
  const mark = useSyncExternalStore(
    keptStore.subscribe,
    () => keptStore.mark(owner),
    () => null,
  );
  // Asked for before the history is there to work the number out from.
  const asked = useRef<Lever | null>(null);
  const choose = (lever: Lever) => {
    asked.current = pending ? lever : null;
    if (pending) return;
    const { history, rows } = view;
    const goal =
      keptStore.goal(owner, weekOf()) ?? weekGoal(rows, history.facts);
    keptStore.chooseMark(owner, waysToType(history, goal)[lever].mark);
  };
  const settle = useEffectEvent(() => {
    if (asked.current != null) choose(asked.current);
  });
  useEffect(() => {
    if (!pending) settle();
  }, [pending]);
  return [mark, choose];
}

const options = [
  ["accuracy", markText.accuracy],
  ["speed", markText.speed],
] as const;

/** The chosen mark, in view for as long as the chapter is typed. A key press never draws it (ISC-207). */
export function ReadMark({
  mark,
  onChoose,
}: {
  readonly mark: Mark | null;
  readonly onChoose: (lever: Lever) => void;
}): ReactNode {
  return (
    <div className={styles.mark} data-gt="read-mark" onMouseDown={keepFocus}>
      <p className={styles.markWords}>
        {mark == null ? (
          markText.none
        ) : (
          <>
            <b>{markText.lever(mark.lever)}:</b> {markText.at(mark)}
          </>
        )}
      </p>
      <TwoWay
        label={markText.label}
        options={options}
        value={mark?.lever as Lever}
        onSelect={onChoose}
      />
    </div>
  );
}

/** A press on the switch leaves the typing where it is. */
const keepFocus = (event: MouseEvent) => {
  event.preventDefault();
};

/** Whether a verse met the mark: a shape, and always the words beside it. */
export function MarkMet({ met }: { readonly met: boolean }): ReactNode {
  return (
    <span className={styles.met} data-gt="mark-met" data-met={met}>
      <Sym name={met ? "tick" : "ring"} />
      {met ? markText.met : markText.notMet}
    </span>
  );
}

/** Whether the chapter made it. */
export function ChapterMark({
  mark,
  numbers,
}: {
  readonly mark: Mark;
  readonly numbers: Pair;
}): ReactNode {
  const met = meets(mark, numbers);
  return (
    <p className={styles.chapterMark} data-gt="chapter-mark" data-met={met}>
      <span>
        <b>{markText.lever(mark.lever)}:</b> {markText.atWithUnit(mark)}
      </span>
      <span className={styles.way}>
        <Sym name={met ? "tick" : "ring"} />
        {markText.chapter(met, mark.lever, numbers)}
      </span>
    </p>
  );
}
