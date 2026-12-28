import { activePack, type Pack } from "@gutentype/content";
import {
  BandAside,
  fraction,
  Heading,
  Readout,
  Readouts,
} from "@gutentype/ink";
import * as styles from "@gutentype/profile/lib/profile.module.less";
import { DayStreak, StreakSection } from "@gutentype/profile/lib/Streak.tsx";
import { VersesTyped, WholeBible } from "@gutentype/profile/lib/WholeBible.tsx";
import { useIntlNumbers } from "@keybr/intl";
import { type Keyboard, useKeyboard } from "@keybr/keyboard";
import { useFormatter } from "@keybr/lesson-ui";
import { AccuracyStreaksSection } from "@keybr/page-profile/lib/profile/AccuracyStreaksSection.tsx";
import { CalendarSection } from "@keybr/page-profile/lib/profile/CalendarSection.tsx";
import { DataScript } from "@keybr/page-profile/lib/profile/DataScript.tsx";
import { ExplainProfile } from "@keybr/page-profile/lib/profile/ExplainProfile.tsx";
import { FooterSection } from "@keybr/page-profile/lib/profile/FooterSection.tsx";
import { HistogramsSection } from "@keybr/page-profile/lib/profile/HistogramsSection.tsx";
import { KeyFrequencyHeatmapSection } from "@keybr/page-profile/lib/profile/KeyFrequencyHeatmapSection.tsx";
import { KeyFrequencyHistogramSection } from "@keybr/page-profile/lib/profile/KeyFrequencyHistogramSection.tsx";
import { KeySpeedChartSection } from "@keybr/page-profile/lib/profile/KeySpeedChartSection.tsx";
import { KeySpeedHistogramSection } from "@keybr/page-profile/lib/profile/KeySpeedHistogramSection.tsx";
import { ProgressOverviewSection } from "@keybr/page-profile/lib/profile/ProgressOverviewSection.tsx";
import { ResultGrouper } from "@keybr/page-profile/lib/profile/ResultGrouper.tsx";
import { ShareProfileLink } from "@keybr/page-profile/lib/profile/ShareProfileLink.tsx";
import { SpeedChartSection } from "@keybr/page-profile/lib/profile/SpeedChartSection.tsx";
import { type NamedUser, Screen, usePageData } from "@keybr/pages-shared";
import {
  DailyStatsMap,
  type KeyStatsMap,
  makeKeyStatsMap,
  makeSummaryStats,
  type Result,
  speedToTime,
  type SummaryStats,
} from "@keybr/result";
import {
  booleanProp,
  numberProp,
  type Settings,
  useSettings,
} from "@keybr/settings";
import { ExplainerBoundary, formatDuration } from "@keybr/widget";
import { clsx } from "clsx";
import { type ReactNode } from "react";
import { useIntl } from "react-intl";

const propAlphabetSize = numberProp("lesson.guided.alphabetSize", 0, {
  min: 0,
  max: 1,
});
const propRecoverKeys = booleanProp("lesson.guided.recoverKeys", false);
const propTargetSpeed = numberProp("lesson.targetSpeed", 175, {
  min: 75,
  max: 750,
});

/*
 * Replaces `@keybr/page-profile/lib/ProfilePage.tsx` at bundle time (keybr-replacements.json, ISC-74).
 * The days and the streak come first (ISC-107), as in the mockup, then the whole-Bible counter by testament and book
 * (ISC-99, ISC-108). Then the Learn numbers in the ink look
 * (mockup screen 6): band stats in `<BandAside>`, All Time and Today `<Readouts>`, the Speed & accuracy SVG chart
 * beside Speed by key bars, followed by all of Keybr's detailed charts and controls so every interaction stays intact
 * (ISC-93).
 */
export function ProfilePage(): ReactNode {
  return (
    <Screen>
      <ExplainerBoundary>
        <div className="gt-stack">
          <StreakSection />
          <WholeBible />
          <ResultGrouper>
            {(keyStatsMap) => <ProfileContent keyStatsMap={keyStatsMap} />}
          </ResultGrouper>
        </div>
      </ExplainerBoundary>
    </Screen>
  );
}

ProfilePage.displayName = "GutentypeProfilePage";

export function ProfileContent({
  keyStatsMap,
}: {
  readonly keyStatsMap: KeyStatsMap;
}): ReactNode {
  const { publicUser } = usePageData();
  const { formatNumber } = useIntlNumbers();
  const { settings } = useSettings();
  const keyboard = useKeyboard();
  const pack = activePack(settings);
  const { results } = keyStatsMap;
  const stats = makeSummaryStats(results);
  const dailyStatsMap = new DailyStatsMap(results);
  const { unlocked, total: totalLetters } = countUnlockedLetters(
    pack,
    keyboard,
    settings,
    results,
  );

  return (
    <div className="gt-stack">
      <DataScript stats={stats} dailyStatsMap={dailyStatsMap} />

      <BandAside>
        <p className="gt-band__stats">
          <VersesTyped />
          <DayStreak />
          <br />
          <b>{formatNumber(stats.count)}</b> lessons ·{" "}
          <b>{formatTypedTime(stats.time)}</b> typed
          <br />
          <b>{formatNumber(unlocked)}</b> of {formatNumber(totalLetters)}{" "}
          letters unlocked
        </p>
      </BandAside>

      <SummaryBlock
        title="All time"
        label="Learn lessons"
        stats={stats}
        large={true}
      />

      <SummaryBlock
        title="Today"
        stats={dailyStatsMap.today.stats}
        large={false}
      />

      <div className="gt-two">
        <RecentSpeedAccuracyChart results={results} />
        <SpeedByKeyBars keyStatsMap={keyStatsMap} pack={pack} />
      </div>

      <div className={styles.details}>
        <div className={styles.controls}>
          <ExplainProfile />
        </div>

        <AccuracyStreaksSection results={results} />

        <HistogramsSection stats={stats} />

        <ProgressOverviewSection keyStatsMap={keyStatsMap} />

        <SpeedChartSection results={results} />

        <KeySpeedChartSection keyStatsMap={keyStatsMap} />

        <KeySpeedHistogramSection keyStatsMap={keyStatsMap} />

        <KeyFrequencyHistogramSection keyStatsMap={keyStatsMap} />

        <KeyFrequencyHeatmapSection keyStatsMap={keyStatsMap} />

        <CalendarSection dailyStatsMap={dailyStatsMap} />

        {publicUser.id != null && (
          <ShareProfileLink user={publicUser as NamedUser} />
        )}

        <FooterSection />
      </div>
    </div>
  );
}

function SummaryBlock({
  title,
  label,
  stats: { count, time, speed, accuracy },
  large,
}: {
  readonly title: ReactNode;
  readonly label?: ReactNode;
  readonly stats: SummaryStats;
  readonly large: boolean;
}): ReactNode {
  const { formatMessage } = useIntl();
  const { formatNumber, formatPercents } = useIntlNumbers();
  const { formatSpeed, speedUnit } = useFormatter();

  return (
    <section className={styles.section}>
      <Heading small={!large} label={label}>
        {title}
      </Heading>
      <Readouts>
        <Readout
          large={large}
          name={formatMessage({ id: "t_Time", defaultMessage: "Time" })}
          value={formatDuration(time)}
        />
        <Readout
          large={large}
          name={formatMessage({
            id: "t_num_Lessons",
            defaultMessage: "Lessons",
          })}
          value={formatNumber(count)}
        />
        <Readout
          large={large}
          name={`${formatMessage({
            id: "t_Top_speed",
            defaultMessage: "Top speed",
          })}, ${speedUnit.id}`}
          value={
            speed.max > 0 ? formatSpeed(speed.max, { unit: false }) : "N/A"
          }
        />
        <Readout
          large={large}
          name={`${formatMessage({
            id: "t_Average_speed",
            defaultMessage: "Average speed",
          })}, ${speedUnit.id}`}
          value={
            speed.avg > 0 ? formatSpeed(speed.avg, { unit: false }) : "N/A"
          }
        />
        <Readout
          large={large}
          name={formatMessage({
            id: "t_Top_accuracy",
            defaultMessage: "Top accuracy",
          })}
          value={accuracy.max > 0 ? formatPercents(accuracy.max) : "N/A"}
        />
        <Readout
          large={large}
          name={formatMessage({
            id: "t_Average_accuracy",
            defaultMessage: "Average accuracy",
          })}
          value={accuracy.avg > 0 ? formatPercents(accuracy.avg) : "N/A"}
        />
      </Readouts>
    </section>
  );
}

function RecentSpeedAccuracyChart({
  results,
}: {
  readonly results: readonly Result[];
}): ReactNode {
  const { speedUnit } = useFormatter();
  const recent = results.slice(-30);
  const startIndex = Math.max(1, results.length - recent.length + 1);
  const endIndex = results.length;

  return (
    <section className={styles.section}>
      <Heading
        small={true}
        label={
          recent.length > 0
            ? `Last ${recent.length} ${recent.length === 1 ? "lesson" : "lessons"}`
            : undefined
        }
      >
        Speed and accuracy
      </Heading>
      {recent.length === 0 ? (
        <div className={clsx("gt-card gt-card--plain", styles.empty)}>
          <p className="gt-hint">
            Finish a Learn lesson to see speed and accuracy over time.
          </p>
        </div>
      ) : (
        <ChartCard
          recent={recent}
          startIndex={startIndex}
          endIndex={endIndex}
          unitName={speedUnit.id === "wpm" ? "words a minute" : speedUnit.id}
          measure={(cpm) => speedUnit.measure(cpm)}
        />
      )}
    </section>
  );
}

function ChartCard({
  recent,
  startIndex,
  endIndex,
  unitName,
  measure,
}: {
  readonly recent: readonly Result[];
  readonly startIndex: number;
  readonly endIndex: number;
  readonly unitName: string;
  readonly measure: (cpm: number) => number;
}): ReactNode {
  const speeds = recent.map((r) => measure(r.speed));
  const accuracies = recent.map((r) => r.accuracy * 100);

  const rawSpeedMin = Math.min(...speeds);
  const rawSpeedMax = Math.max(...speeds);
  const speedMin = Math.max(0, Math.floor((rawSpeedMin - 5) / 10) * 10);
  const speedMax = Math.max(
    speedMin + 30,
    Math.ceil((rawSpeedMax + 5) / 10) * 10,
  );

  const rawAccMin = Math.min(...accuracies);
  const accMax = 100;
  const accMin = Math.max(0, Math.min(85, Math.floor(rawAccMin / 5) * 5));

  const W = 520;
  const topY = 10;
  const botY = 160;
  const spanY = botY - topY;
  const xFor = (i: number) =>
    recent.length === 1 ? W / 2 : (i / (recent.length - 1)) * (W - 6);
  const ySpeed = (v: number) =>
    botY - ((v - speedMin) / (speedMax - speedMin)) * spanY;
  const yAcc = (v: number) => botY - ((v - accMin) / (accMax - accMin)) * spanY;

  const speedPoints = speeds
    .map((v, i) => `${xFor(i).toFixed(1)},${ySpeed(v).toFixed(1)}`)
    .join(" ");
  const accPoints = accuracies
    .map((v, i) => `${xFor(i).toFixed(1)},${yAcc(v).toFixed(1)}`)
    .join(" ");

  const lastX = xFor(recent.length - 1);
  const lastSpeedY = ySpeed(speeds[speeds.length - 1]);
  const lastAccY = yAcc(accuracies[accuracies.length - 1]);

  const speedTicks = [0, 1, 2, 3].map((k) =>
    Math.round(speedMax - (k * (speedMax - speedMin)) / 3),
  );
  const accTicks = [0, 1, 2, 3].map((k) =>
    Math.round(accMax - (k * (accMax - accMin)) / 3),
  );

  const firstSpeed = Math.round(speeds[0]);
  const lastSpeed = Math.round(speeds[speeds.length - 1]);
  const lastAcc = Math.round(accuracies[accuracies.length - 1]);

  return (
    <div className="gt-card gt-chart">
      <ul className="gt-legend">
        <li>
          <svg className="gt-chart__key" viewBox="0 0 34 12" aria-hidden="true">
            <path d="M0 6H24" className="gt-line--speed" />
            <rect
              x="22"
              y="0"
              width="12"
              height="12"
              className="gt-mark--speed"
            />
          </svg>
          Speed: {unitName}, left scale
        </li>
        <li>
          <svg className="gt-chart__key" viewBox="0 0 34 12" aria-hidden="true">
            <path d="M0 6H22" className="gt-line--accuracy" />
            <circle cx="28" cy="6" r="4.5" className="gt-mark--accuracy" />
          </svg>
          Accuracy: percent, right scale
        </li>
      </ul>

      <div className="gt-chart__plot" dir="ltr">
        <div className="gt-chart__axis" aria-hidden="true">
          {speedTicks.map((tick, i) => (
            <span key={i}>{tick}</span>
          ))}
        </div>
        <svg
          className={styles.chartSvg}
          viewBox="0 0 520 170"
          role="img"
          aria-label={
            recent.length > 1
              ? `Speed moves from ${firstSpeed} to ${lastSpeed} ${unitName} over the last ${recent.length} lessons; latest accuracy is ${lastAcc} percent`
              : `Speed is ${lastSpeed} ${unitName} in lesson ${endIndex}; accuracy is ${lastAcc} percent`
          }
        >
          <path d="M0 10H520M0 60H520M0 110H520" className="gt-line--grid" />
          <path d="M0 160H520" className="gt-line--axis" />
          {recent.length > 1 && (
            <>
              <polyline points={accPoints} className="gt-line--accuracy" />
              <polyline
                points={speedPoints}
                className="gt-line--speed"
                strokeLinejoin="round"
              />
            </>
          )}
          <rect
            x={lastX - 6}
            y={lastSpeedY - 6}
            width="12"
            height="12"
            className="gt-mark--speed"
          />
          <circle
            cx={lastX}
            cy={lastAccY}
            r="5.5"
            className="gt-mark--accuracy"
          />
        </svg>
        <div className="gt-chart__axis gt-chart__axis--r" aria-hidden="true">
          {accTicks.map((tick, i) => (
            <span key={i}>{tick}%</span>
          ))}
        </div>
      </div>

      <div className="gt-chart__x" dir="ltr">
        {startIndex < endIndex && <span>Lesson {startIndex}</span>}
        <span>Lesson {endIndex}</span>
      </div>
    </div>
  );
}

function SpeedByKeyBars({
  keyStatsMap,
  pack,
}: {
  readonly keyStatsMap: KeyStatsMap;
  readonly pack: Pack;
}): ReactNode {
  const { speedUnit, formatSpeed } = useFormatter();
  const unlockIndex = new Map<number, number>();
  let pos = 0;
  for (const ch of pack.letterOrder) {
    const cp = ch.codePointAt(0);
    if (cp != null && !unlockIndex.has(cp)) {
      unlockIndex.set(cp, pos++);
    }
  }
  const entries = [...keyStatsMap]
    .filter((s) => s.timeToType != null && s.timeToType > 0)
    .map((s) => ({
      codePoint: s.letter.codePoint,
      label: s.letter.label,
      cpm: 60_000 / s.timeToType!,
    }))
    .sort(
      (a, b) =>
        (unlockIndex.get(a.codePoint) ?? Number.POSITIVE_INFINITY) -
        (unlockIndex.get(b.codePoint) ?? Number.POSITIVE_INFINITY),
    );
  const maxCpm = Math.max(1, ...entries.map((e) => e.cpm));

  return (
    <section className={styles.section}>
      <Heading
        small={true}
        label={speedUnit.id === "wpm" ? "Words a minute" : speedUnit.id}
      >
        Speed by key
      </Heading>
      {entries.length === 0 ? (
        <div className={clsx("gt-card gt-card--plain", styles.empty)}>
          <p className="gt-hint">No per-key speeds yet.</p>
        </div>
      ) : (
        <ul className={clsx("gt-card gt-card--plain gt-bars", styles.bars)}>
          {entries.map(({ label, cpm }) => (
            <li key={label}>
              <span>{label}</span>
              <i style={fraction(cpm / maxCpm)} />
              <span className={styles.barVal}>
                {formatSpeed(cpm, { unit: false })}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * Computes the real guided-lesson unlocked letter count using the same rule as Keybr's `GuidedLesson.update`:
 * starts at 6 of the pack's keyboard-supported letters and unlocks the next letter when all previous included
 * letters reach target speed (independent of Profile's character-class filter).
 */
export function countUnlockedLetters(
  pack: Pack,
  keyboard: Keyboard,
  settings: Settings,
  results: readonly Result[],
): { readonly unlocked: number; readonly total: number } {
  const codePoints = keyboard.getCodePoints();
  const letters: KeyStatsMap["letters"][number][] = [];
  for (const [ch, count] of pack.info.letters) {
    const codePoint = ch.codePointAt(0)!;
    if (codePoints.has(codePoint)) {
      letters.push({
        codePoint,
        f: count,
        label: ch.toUpperCase(),
      } as KeyStatsMap["letters"][number]);
    }
  }
  const total = letters.length;
  if (total === 0) {
    return { unlocked: 0, total: 0 };
  }

  const alphabetSize = settings.get(propAlphabetSize);
  const recoverKeys = settings.get(propRecoverKeys);
  const targetTime = speedToTime(settings.get(propTargetSpeed));
  const confidenceOf = (timeToType: number | null): number =>
    timeToType != null && Number.isFinite(timeToType) && timeToType > 0
      ? targetTime / timeToType
      : 0;

  const letterStats = makeKeyStatsMap(letters, results);
  const minSize = 6;
  const maxSize = minSize + Math.round((total - minSize) * alphabetSize);

  const included: {
    readonly confidence: number;
    readonly bestConfidence: number;
  }[] = [];

  for (const letter of letters) {
    const stats = letterStats.get(letter);
    const confidence = confidenceOf(stats.timeToType);
    const bestConfidence = confidenceOf(stats.bestTimeToType);

    if (included.length < minSize || included.length < maxSize) {
      included.push({ confidence, bestConfidence });
      continue;
    }

    if (bestConfidence >= 1) {
      included.push({ confidence, bestConfidence });
      continue;
    }

    if (recoverKeys) {
      if (included.every((k) => k.confidence >= 1)) {
        included.push({ confidence, bestConfidence });
      }
    } else {
      if (included.every((k) => k.bestConfidence >= 1)) {
        included.push({ confidence, bestConfidence });
      }
    }
  }

  return { unlocked: included.length, total };
}

function formatTypedTime(ms: number): string {
  const totalMinutes = Math.floor(ms / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0) {
    return `${hours} h ${minutes} min`;
  }
  return `${minutes} min`;
}
