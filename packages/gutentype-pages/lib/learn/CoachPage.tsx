import { useScore } from "@gutentype/challenge";
import { type LearnRow, learnRows } from "@gutentype/content";
import { type HistoryView, type TypedVerse } from "@gutentype/engine";
import { views } from "@gutentype/ink/lib/practice-kit.ts";
import { type ScriptureLesson } from "@gutentype/lesson";
import { useHistory } from "@gutentype/read";
import { useResults } from "@keybr/result";
import { useSettings } from "@keybr/settings";
import { useView } from "@keybr/widget";
import {
  type ComponentType,
  type ReactNode,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useLocation, useNavigate } from "react-router";
import * as styles from "./Coach.module.less";
import { type Coach, type RowProps } from "./coach.ts";
import { CoachNote } from "./CoachNote.tsx";
import { KeysLine } from "./KeysLine.tsx";
import { toLetters } from "./letters-again.ts";
import { RowDoing } from "./RowDoing.tsx";
import { RowImproving } from "./RowImproving.tsx";
import { RowWays } from "./RowWays.tsx";
import { RowWork } from "./RowWork.tsx";
import { useStage } from "./stage.ts";

const rows: Readonly<Record<LearnRow, ComponentType<RowProps>>> = {
  now: RowDoing,
  chart: RowImproving,
  work: RowWork,
  ways: RowWays,
};

/**
 * Learn past the letters: the coach's note, then four rows that open one at a time (ISC-184). Everything on it is
 * measured on Read.
 */
export function CoachPage({
  lesson,
  records,
}: {
  readonly lesson: ScriptureLesson;
  readonly records: readonly TypedVerse[];
}): ReactNode {
  useStage("coach");
  const [today] = useState(() => Date.now());
  const view = useSettled(useHistory({ texts: true }));
  const score = useScore(view);
  const coach = useMemo<Coach>(
    () => ({ records, view, lesson, today, score }),
    [records, view, lesson, today, score],
  );
  const [open, toggle] = useOpenRow();
  return (
    <div data-gt="learn-coach">
      <CoachNote coach={coach} />
      <div className="gt-wrap gt-main gt-stack">
        <div className={styles.rows} data-gt="coach-rows">
          {learnRows.map((row) => {
            const Row = rows[row];
            return (
              <Row
                key={row}
                coach={coach}
                open={open === row}
                onToggle={() => {
                  toggle(row);
                }}
              />
            );
          })}
        </div>
        <KeysLine />
        <div className="gt-row">
          <LettersButton lesson={lesson} />
          <SettingsButton />
        </div>
      </div>
    </div>
  );
}

/**
 * The first view until there is one to show numbers from. The rows of each translation come one after the other, and
 * everything on the page would be worked out again for each, only to say that it is still reading.
 */
function useSettled(view: HistoryView): HistoryView {
  const [first] = useState(view);
  return first.pending && view.pending ? first : view;
}

/** What a row's own click leaves in the history, so that the page stays where it is. */
const clicked = "row";

/** The open row is in the address, so Back and a reload find it, and a link from elsewhere can open one. */
function useOpenRow(): readonly [LearnRow | null, (row: LearnRow) => void] {
  const { search, hash, state, key } = useLocation();
  const navigate = useNavigate();
  const open = learnRows.find((row) => hash === `#${row}`) ?? null;
  useEffect(() => {
    if (hash !== "" && state !== clicked) {
      document.getElementById(hash.slice(1))?.scrollIntoView?.();
    }
  }, [hash, state, key]);
  const toggle = (row: LearnRow) => {
    void navigate(
      { search, hash: open === row ? "" : row },
      { replace: true, state: clicked },
    );
  };
  return [open, toggle];
}

/** The way back to the letter lessons, for someone who types fast and wants to learn the keys (ISC-223). */
function LettersButton({
  lesson,
}: {
  readonly lesson: ScriptureLesson;
}): ReactNode {
  const { settings, updateSettings } = useSettings();
  const { results } = useResults();
  return (
    <button
      type="button"
      className="gt-chipbtn"
      onClick={() => {
        updateSettings(toLetters(settings, lesson, results, Date.now()));
        globalThis.scrollTo?.(0, 0);
      }}
    >
      Practice from the first letters
    </button>
  );
}

/** The way to the keyboard, the target speed and a text of one's own, as on the practice screen. */
function SettingsButton(): ReactNode {
  const { setView } = useView(views);
  return (
    <div>
      <button
        type="button"
        className="gt-chipbtn"
        onClick={() => {
          setView("settings");
        }}
      >
        Learn settings
      </button>
    </div>
  );
}
