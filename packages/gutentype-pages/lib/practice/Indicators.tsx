import { fraction, Heading, Readout, Readouts } from "@gutentype/ink";
import {
  KeyExtendedDetails,
  type LessonState,
  names,
  useFormatter,
} from "@gutentype/ink/lib/practice-kit.ts";
import * as styles from "@gutentype/pages/lib/practice/Practice.module.less";
import { useIntlNumbers } from "@keybr/intl";
import {
  type DailyGoal,
  LearningRate,
  type LessonKey,
  type LessonKeys,
  Target,
} from "@keybr/lesson";
import {
  type KeyStatsMap,
  SpeedUnit,
  type StreakList,
  type SummaryStats,
  timeToSpeed,
} from "@keybr/result";
import { type Settings } from "@keybr/settings";
import { Popup, Portal } from "@keybr/widget";
import { clsx } from "clsx";
import { memo, type ReactNode, useEffect, useMemo, useState } from "react";

function signedDelta(formatted: string, delta: number): string {
  return delta > 0 ? `+${formatted}` : formatted;
}

function deltaText(formatted: string, delta: number): ReactNode {
  return (
    <span title="Change compared to previous average">
      {signedDelta(formatted, delta)}
      <span className={styles.srOnly}> compared to previous average</span>
    </span>
  );
}

/**
 * Top bar of the Learn screen: Speed, Accuracy, Score, Lesson readouts and
 * the daily goal bar. Memoized on `summaryStats` and `dailyGoal` (stable
 * references during a lesson) so it never re-renders on a keystroke.
 */
export const TopIndicators = memo(function TopIndicators({
  summaryStats,
  dailyGoal,
}: {
  readonly summaryStats: SummaryStats;
  readonly dailyGoal: DailyGoal;
}): ReactNode {
  const { formatNumber, formatPercents } = useIntlNumbers();
  const { speedUnit, speedUnitName, formatSpeed } = useFormatter();

  const hasHistory = summaryStats.count > 0;
  const speedLabel =
    speedUnit === SpeedUnit.WPM ? "Words a minute" : speedUnitName;

  const speedChange =
    hasHistory && summaryStats.speed.delta !== 0
      ? {
          up: summaryStats.speed.delta > 0,
          text: deltaText(
            formatSpeed(summaryStats.speed.delta, { unit: false }),
            summaryStats.speed.delta,
          ),
        }
      : null;

  const accuracyChange =
    hasHistory && summaryStats.accuracy.delta !== 0
      ? {
          up: summaryStats.accuracy.delta > 0,
          text: deltaText(
            formatPercents(summaryStats.accuracy.delta),
            summaryStats.accuracy.delta,
          ),
        }
      : null;

  const scoreChange =
    hasHistory && summaryStats.score.delta !== 0
      ? {
          up: summaryStats.score.delta > 0,
          text: deltaText(
            formatNumber(summaryStats.score.delta, 0),
            summaryStats.score.delta,
          ),
        }
      : null;

  const rawMinutes = Math.floor(dailyGoal.value * dailyGoal.goal);
  const doneMinutes =
    dailyGoal.value < 1
      ? Math.min(rawMinutes, Math.max(0, dailyGoal.goal - 1))
      : rawMinutes;
  const goalLabel = `${doneMinutes} of ${dailyGoal.goal} ${dailyGoal.goal === 1 ? "minute" : "minutes"}`;

  return (
    <div id={names.indicators} className={styles.topRow}>
      <Readouts>
        <Readout
          id={names.speed}
          name={speedLabel}
          value={formatSpeed(summaryStats.speed.last, { unit: false })}
          change={speedChange}
          large={true}
        />
        <Readout
          id={names.accuracy}
          name="Accuracy"
          value={formatPercents(summaryStats.accuracy.last)}
          change={accuracyChange}
          large={true}
        />
        <Readout
          id={names.score}
          name="Score"
          value={formatNumber(summaryStats.score.last, 0)}
          change={scoreChange}
          large={true}
        />
        <Readout
          name="Lesson"
          value={formatNumber(summaryStats.count + 1, 0)}
          large={true}
        />
      </Readouts>
      {dailyGoal.goal > 0 && (
        <div id={names.dailyGoal} className="gt-goal">
          <span className="gt-label">Daily goal · {goalLabel}</span>
          <div className="gt-goal__bar" role="img" aria-label={goalLabel}>
            <i style={fraction(dailyGoal.value)} />
          </div>
        </div>
      )}
    </div>
  );
});

const LETTER_LEGEND = (
  <ul className="gt-legend">
    <li>
      <span className="gt-legend-key gt-legend-key--meter" />
      bar: how sure you are
    </li>
    <li>
      <span className="gt-legend-key gt-legend-key--focus" />
      thick: this lesson&apos;s key
    </li>
    <li>
      <span className="gt-legend-key gt-legend-key--locked" />
      dashed: not unlocked
    </li>
  </ul>
);

type PopupState = Readonly<
  | { type: "hidden" }
  | { type: "visible-in"; key: LessonKey; elem: Element }
  | { type: "visible"; key: LessonKey; elem: Element }
  | { type: "visible-out"; key: LessonKey; elem: Element }
>;

/**
 * Letters section below the keyboard: heading with unlocked count + lessons
 * remaining, the 26-tile `.gt-letters` row with 300ms hover details popup,
 * the `.gt-legend` key, and the single mono line carrying current-key stats
 * and accuracy streak. Memoized on lesson-stable references so keystrokes
 * never re-render it.
 */
export const LettersIndicators = memo(function LettersIndicators({
  lessonKeys,
  streakList,
  keyStatsMap,
  settings,
}: {
  readonly lessonKeys: LessonKeys;
  readonly streakList: StreakList;
  readonly keyStatsMap: KeyStatsMap;
  readonly settings: Settings;
}): ReactNode {
  const { formatPercents } = useIntlNumbers();
  const { formatSpeed, formatConfidence, formatLearningRate } = useFormatter();
  const [popup, setPopup] = useState<PopupState>({ type: "hidden" });

  useEffect(() => {
    if (popup.type === "visible-in") {
      const id = window.setTimeout(() => {
        setPopup((prev) =>
          prev.type === "visible-in" ? { ...prev, type: "visible" } : prev,
        );
      }, 300);
      return () => {
        window.clearTimeout(id);
      };
    }
    if (popup.type === "visible-out") {
      const id = window.setTimeout(() => {
        setPopup({ type: "hidden" });
      }, 300);
      return () => {
        window.clearTimeout(id);
      };
    }
    return undefined;
  }, [popup]);

  const { keys, unlockedCount, totalCount, focusedKey, learningRate } =
    useMemo(() => {
      const all = [...lessonKeys];
      let unlocked = 0;
      let focused: LessonKey | null = null;
      for (const k of all) {
        if (k.isIncluded) {
          unlocked += 1;
        }
        if (k.isFocused) {
          focused = k;
        }
      }
      const lr =
        focused != null
          ? LearningRate.from(focused.samples, new Target(settings))
          : null;
      return {
        keys: all,
        unlockedCount: unlocked,
        totalCount: all.length,
        focusedKey: focused,
        learningRate: lr,
      };
    }, [lessonKeys, settings]);

  const headingLabel = useMemo(() => {
    const base =
      unlockedCount === totalCount
        ? `All ${totalCount} unlocked`
        : `${unlockedCount} of ${totalCount} unlocked`;
    const rem = learningRate?.remainingLessons;
    if (rem != null && Number.isFinite(rem)) {
      return `${base} · about ${rem} ${rem === 1 ? "lesson" : "lessons"} to the next one`;
    }
    return base;
  }, [unlockedCount, totalCount, learningRate]);

  const streakText = useMemo(() => {
    const parts: string[] = [];
    for (const { level, results } of streakList) {
      if (results.length > 0) {
        const count =
          results.length === 1 ? "One lesson" : `${results.length} lessons`;
        parts.push(`${count} with ${formatPercents(level)} accuracy.`);
      }
    }
    return parts.length > 0 ? parts.join(" ") : "No accuracy streaks.";
  }, [streakList, formatPercents]);

  const handleMouseOver = (event: React.MouseEvent<HTMLDivElement>) => {
    const tile = (event.target as Element | null)?.closest("[data-code-point]");
    if (tile == null) {
      return;
    }
    const related = (event.relatedTarget as Element | null)?.closest(
      "[data-code-point]",
    );
    if (related === tile) {
      return;
    }
    const cp = Number(tile.getAttribute("data-code-point"));
    const key = lessonKeys.find(cp);
    if (key != null) {
      setPopup({ type: "visible-in", key, elem: tile });
    }
  };

  const handleMouseOut = (event: React.MouseEvent<HTMLDivElement>) => {
    const tile = (event.target as Element | null)?.closest("[data-code-point]");
    if (tile == null) {
      return;
    }
    const related = (event.relatedTarget as Element | null)?.closest(
      "[data-code-point]",
    );
    if (related === tile) {
      return;
    }
    setPopup((prev) => {
      if (prev.type === "visible-in") {
        return { type: "hidden" };
      }
      if (prev.type === "visible") {
        return { ...prev, type: "visible-out" };
      }
      return prev;
    });
  };

  return (
    <div className={styles.lettersSection}>
      <div className={styles.lettersHead}>
        <Heading small={true} label={headingLabel}>
          Letters
        </Heading>
      </div>
      <div
        id={names.keySet}
        className="gt-letters"
        aria-label="Letters in the order they unlock"
        onMouseOver={handleMouseOver}
        onMouseOut={handleMouseOut}
      >
        {keys.map((lessonKey) => {
          const {
            letter: { codePoint, label },
            confidence,
            isIncluded,
            isFocused,
          } = lessonKey;
          return (
            <span
              key={codePoint}
              className={clsx(
                "gt-lk",
                !isIncluded && "gt-lk--locked",
                isIncluded && isFocused && "gt-lk--focus",
              )}
              data-code-point={codePoint}
            >
              {label}
              {isIncluded && <i style={fraction(confidence ?? 0)} />}
            </span>
          );
        })}
      </div>
      {LETTER_LEGEND}
      <p className={styles.monoLine}>
        <span id={names.currentKey}>
          {focusedKey != null ? (
            focusedKey.timeToType != null &&
            focusedKey.bestTimeToType != null &&
            focusedKey.confidence != null &&
            focusedKey.bestConfidence != null ? (
              <>
                Current key: <b>{focusedKey.letter.label}</b> · Last speed{" "}
                <b>{formatSpeed(timeToSpeed(focusedKey.timeToType))}</b> (
                {formatConfidence(focusedKey.confidence)}) · Top speed{" "}
                <b>{formatSpeed(timeToSpeed(focusedKey.bestTimeToType))}</b> (
                {formatConfidence(focusedKey.bestConfidence)}) · Learning rate{" "}
                <b>{formatLearningRate(learningRate?.learningRate ?? null)}</b>
              </>
            ) : (
              <>
                Current key: <b>{focusedKey.letter.label}</b> · Not calibrated,
                need more samples.
              </>
            )
          ) : (
            "Current key: All keys are unlocked."
          )}
        </span>
        <span className={styles.monoSep} aria-hidden="true">
          ·
        </span>
        <span id={names.streakList}>{streakText}</span>
      </p>
      {(popup.type === "visible" || popup.type === "visible-out") && (
        <Portal>
          <Popup
            anchor={popup.elem}
            onMouseEnter={() => {
              setPopup((prev) =>
                prev.type === "hidden" ? prev : { ...prev, type: "visible" },
              );
            }}
            onMouseLeave={() => {
              setPopup((prev) =>
                prev.type === "hidden"
                  ? prev
                  : { ...prev, type: "visible-out" },
              );
            }}
          >
            <KeyExtendedDetails
              lessonKey={popup.key}
              keyStats={keyStatsMap.get(popup.key.letter)}
            />
          </Popup>
        </Portal>
      )}
    </div>
  );
});

/*
 * Swapped in for Keybr's page-practice/lib/practice/Indicators.tsx.
 * Renders the top readouts + daily goal bar (and exports `TopIndicators` and
 * `LettersIndicators` so `Presenter.tsx` can place letters below the keyboard).
 */
export const Indicators = memo(function Indicators({
  state,
}: {
  readonly state: LessonState;
}): ReactNode {
  return (
    <div className={styles.stack}>
      <TopIndicators
        summaryStats={state.summaryStats}
        dailyGoal={state.dailyGoal}
      />
      <LettersIndicators
        lessonKeys={state.lessonKeys}
        streakList={state.streakList}
        keyStatsMap={state.keyStatsMap}
        settings={state.settings}
      />
    </div>
  );
});
Indicators.displayName = "GutentypeInkIndicators";
