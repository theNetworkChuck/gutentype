import {
  type Span,
  type TypedVerse,
  type VerseLocation,
} from "@gutentype/engine";
import { TypingLegend, TypingScreen } from "@gutentype/ink";
import { useKeepVisible, VerseMinutes, VerseSession } from "@gutentype/read";
import { useSettings } from "@keybr/settings";
import {
  Feedback,
  type LineList,
  toTextDisplaySettings,
  toTextInputSettings,
} from "@keybr/textinput";
import { TextArea } from "@keybr/textinput-ui";
import { type Focusable } from "@keybr/widget";
import { clsx } from "clsx";
import {
  type MouseEvent,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import * as styles from "./Drill.module.less";
import { verseText } from "./format.ts";

/** Read's own input event: the pages package has no line to the package that names it. */
type InputEvent = Parameters<VerseSession["onInput"]>[0];

export type DrillTypingProps = {
  /** The verse the text comes from. */
  readonly verse: VerseLocation;
  readonly text: string;
  /** The part that counts, in code points of the text. Without it, all of it does. */
  readonly mark?: Span;
  /** How often something was typed here before: another number is another go, also at the same text. */
  readonly go: number;
  /** The right end of the line above the text. */
  readonly aside: ReactNode;
  /** The pass mark, where the foot of the screen says it. */
  readonly passMark?: string;
  /**
   * The text was typed to its end. The record is for the pass rule alone and is stored nowhere (ISC-201). Null: the
   * browser's clock gave times that cannot be used.
   */
  readonly onFinish: (record: TypedVerse | null) => void;
};

/**
 * The screen a drill is typed on: Read's verse session and minutes on Keybr's text area. It takes the minutes to today
 * as Read does (ISC-201) and hands what was typed to nobody but the drill.
 *
 * The same box goes from text to text, for a phone closes its keyboard when the box that is typed in goes away.
 */
export function DrillTyping({
  verse,
  text,
  mark,
  go,
  aside,
  passMark,
  onFinish,
}: DrillTypingProps): ReactNode {
  const { settings } = useSettings();
  const display = useMemo(() => toTextDisplaySettings(settings), [settings]);
  const begin = () => {
    const session = new VerseSession(
      verse,
      text,
      toTextInputSettings(settings),
    );
    return { go, session, lines: session.lines, miss: false };
  };
  const [typing, setTyping] = useState(begin);
  let { session, lines, miss } = typing;
  if (typing.go !== go) {
    // Another go: nothing of the last one is ever drawn.
    const next = begin();
    ({ session, lines, miss } = next);
    setTyping(next);
  }
  const [minutes] = useState(() => new VerseMinutes());
  const boxRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const focusRef = useRef<Focusable>(null);
  const [focusCount, setFocusCount] = useState(0);
  const follow = useKeepVisible(boxRef, true);

  // The hidden textarea Keybr types into gets a name. What is to be typed goes with it, for the text is drawn beside it.
  useEffect(() => {
    boxRef.current
      ?.querySelector("textarea")
      ?.setAttribute("aria-label", `Type: ${text}`);
  }, [text]);

  useEffect(
    () => () => {
      minutes.begin();
    },
    [minutes, go],
  );
  useEffect(() => minutes.watch(), [minutes]);

  useLayoutEffect(() => {
    focusRef.current?.focus();
    follow();
  }, [go, follow]);
  useLayoutEffect(() => follow("key"), [lines, follow]);
  // The caret is drawn in the render that counts the focus, so there is one to follow by now.
  useLayoutEffect(() => {
    if (focusCount > 0) follow();
  }, [focusCount, follow]);

  const handleInput = (event: InputEvent) => {
    if (session.completed) return;
    minutes.key(event.timeStamp);
    const { feedback, row, record } = session.onInput(event);
    setTyping({
      go,
      session,
      lines: session.lines,
      miss: feedback === Feedback.Failed,
    });
    if (row != null) onFinish(record);
  };

  const handleFocus = useCallback(() => {
    setFocusCount((count) => count + 1);
  }, []);
  const handleBlur = useCallback(() => {
    setTyping((prev) => (prev.miss ? { ...prev, miss: false } : prev));
  }, []);

  return (
    <div
      ref={boxRef}
      data-gt="drill-typing"
      // A press on the screen must not take the focus out of it: Keybr then draws the text anew and the click is lost.
      onMouseDown={keepFocus}
      onClick={() => {
        // A box that has the focus does not bring a phone's keyboard up again, so it is taken away and given back.
        if (!finePointer()) focusRef.current?.blur();
        focusRef.current?.focus();
      }}
    >
      <TypingScreen
        verse={true}
        miss={miss}
        meta={[<b key="verse">{verseText(verse)}</b>, aside]}
        foot={
          <>
            {passMark != null && (
              <p className={styles.passMark} data-gt="drill-pass-mark">
                {passMark}
              </p>
            )}
            <TypingLegend />
          </>
        }
      >
        <div
          ref={textRef}
          className={clsx(styles.text, mark != null && styles.marked)}
        >
          <TextArea
            focusRef={focusRef}
            settings={display}
            lines={lines}
            wrap={true}
            onInput={handleInput}
            onFocus={handleFocus}
            onBlur={handleBlur}
          />
          {mark != null && (
            <Aim
              textRef={textRef}
              lines={lines}
              mark={mark}
              typed={session.textInput.pos}
              length={session.textInput.length}
            />
          )}
        </div>
      </TypingScreen>
    </div>
  );
}

const keepFocus = (event: MouseEvent) => {
  event.preventDefault();
};

const finePointer = (): boolean => {
  try {
    return globalThis.matchMedia?.("(pointer: fine)").matches ?? false;
  } catch {
    return false;
  }
};

type Box = {
  readonly left: number;
  readonly top: number;
  readonly width: number;
};

/**
 * The marked part of the text: a line under it and an arrow over its start. Keybr's text area has no place for a mark
 * of ours on its characters, so it is drawn over them, where the browser says they are.
 */
function Aim({
  textRef,
  lines,
  mark: [start, end],
  typed,
  length,
}: {
  readonly textRef: RefObject<HTMLElement | null>;
  readonly lines: LineList;
  readonly mark: Span;
  readonly typed: number;
  readonly length: number;
}): ReactNode {
  const [boxes, setBoxes] = useState<readonly Box[]>([]);
  // Wrong characters stand in the text where they were typed, before what is still to type.
  const stray = lines.lines.reduce((n, { chars }) => n + chars.length, -length);
  const from = start < typed ? start : start + stray;
  const to = end <= typed ? end : end + stray;
  const measure = useCallback(() => {
    const root = textRef.current;
    if (root == null) return;
    const next = boxesOf(root, from, to);
    setBoxes((boxes) =>
      JSON.stringify(boxes) === JSON.stringify(next) ? boxes : next,
    );
  }, [textRef, from, to]);
  useLayoutEffect(measure, [measure, lines]);
  useEffect(() => {
    const root = textRef.current;
    if (root == null) return;
    let left = false;
    const resize = new ResizeObserver(measure);
    resize.observe(root);
    void document.fonts?.ready.then(() => {
      if (!left) measure();
    });
    return () => {
      left = true;
      resize.disconnect();
    };
  }, [textRef, measure]);
  return (
    <div
      className={styles.aim}
      data-gt="drill-mark"
      data-from={from}
      data-to={to}
      aria-hidden="true"
    >
      {boxes.map(({ left, top, width }, i) => (
        <i key={i} style={{ left, top, width }} />
      ))}
    </div>
  );
}

/** Where some characters of the text are drawn, one box a row, from the corner of `root`. */
function boxesOf(root: HTMLElement, from: number, to: number): Box[] {
  const text = root.querySelector("[dir]");
  if (text == null) return [];
  const range = document.createRange();
  const walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
  let at = 0;
  let begun = false;
  for (let node = walker.nextNode(); node != null; node = walker.nextNode()) {
    let offset = 0;
    for (const char of node.nodeValue ?? "") {
      if (at === from) {
        range.setStart(node, offset);
        begun = true;
      }
      offset += char.length;
      at++;
      if (begun && at === to) {
        range.setEnd(node, offset);
        return rowsOf([...(range.getClientRects?.() ?? [])], root);
      }
    }
  }
  return [];
}

function rowsOf(rects: readonly DOMRect[], root: HTMLElement): Box[] {
  const origin = root.getBoundingClientRect();
  const rows: { left: number; right: number; bottom: number }[] = [];
  for (const { left, right, bottom, width } of rects) {
    if (width === 0) continue;
    const row = rows.find((row) => Math.abs(row.bottom - bottom) < 4);
    if (row == null) {
      rows.push({ left, right, bottom });
    } else {
      row.left = Math.min(row.left, left);
      row.right = Math.max(row.right, right);
    }
  }
  return rows.map(({ left, right, bottom }) => ({
    left: left - origin.left,
    top: bottom - origin.top,
    width: right - left,
  }));
}
