import { Heading, Readout, Readouts } from "@gutentype/ink";
import { type Comparison } from "@gutentype/profile/lib/population.ts";
import * as styles from "@gutentype/profile/lib/report.module.less";
import { useComparison } from "@gutentype/profile/lib/useComparison.ts";
import {
  AccuracyHistogram,
  RollingSpeedChart,
  SpeedHistogram,
  TimeToTypeHistogram,
} from "@keybr/chart";
import { useIntlNumbers } from "@keybr/intl";
import { useFormatter } from "@keybr/lesson-ui";
import { Replay } from "@keybr/page-typing-test/lib/components/Replay.tsx";
import { type TestResult } from "@keybr/page-typing-test/lib/session/index.ts";
import { views } from "@keybr/page-typing-test/lib/views.tsx";
import { Screen } from "@keybr/pages-shared";
import {
  formatDuration,
  Kbd,
  Name,
  useHotkeys,
  useView,
  Value,
} from "@keybr/widget";
import { clsx } from "clsx";
import { type ReactNode } from "react";

/*
 * Replaces `@keybr/page-typing-test/lib/components/ReportScreen.tsx` at bundle time (keybr-replacements.json,
 * ISC-74). Keybr's report, dressed in the ink kit and fitted to 390px, with Gutentype's 90-day Learn lesson
 * comparison in place of keybr.com's shipped distribution (ISC-75).
 */

export function ReportScreen({ result }: { result: TestResult }) {
  const { setView } = useView(views);
  const { formatNumber } = useIntlNumbers();
  const { speedUnit, formatSpeed } = useFormatter();
  const comparison = useComparison();

  const handleNext = () => setView("test");

  useHotkeys({
    ["Enter"]: handleNext,
  });

  const { time, speed, length, errors, accuracy } = result.stats;

  return (
    <Screen>
      <div className="gt-stack">
        <section className={clsx("gt-card", styles.card)}>
          <Heading small={true}>Test results</Heading>
          <Readouts>
            <Readout
              large={true}
              name="Speed"
              value={`${formatSpeed(speed, { unit: false })} ${speedUnit.id}`}
            />
            <Readout
              large={true}
              name="Accuracy"
              value={`${formatNumber(accuracy * 100, 2)}%`}
            />
            <Readout name="Characters" value={formatNumber(length)} />
            <Readout name="Errors" value={formatNumber(errors)} />
            <Readout
              name="Time"
              value={formatDuration(time, { showMillis: true })}
            />
          </Readouts>
          <div className={styles.actions}>
            <button
              type="button"
              className="gt-btn gt-btn--main gt-btn--lg"
              onClick={handleNext}
            >
              Next test
            </button>
            <p className="gt-hint">
              Press <Kbd>Enter</Kbd> to start a new test.
            </p>
          </div>
        </section>

        <ReportComparison
          comparison={comparison}
          speed={speed}
          accuracy={accuracy}
        />

        <section className={clsx("gt-card gt-card--plain", styles.card)}>
          <Heading small={true}>Time to type a character</Heading>
          <div className={styles.chartBox}>
            <TimeToTypeHistogram
              steps={result.steps}
              width="100%"
              height="15rem"
            />
          </div>
        </section>

        <section className={clsx("gt-card gt-card--plain", styles.card)}>
          <Heading small={true}>Typing speed over time</Heading>
          <div className={styles.chartBox}>
            <RollingSpeedChart
              stats={result.stats}
              steps={result.steps}
              width="100%"
              height="15rem"
            />
          </div>
        </section>

        <section className={clsx("gt-card gt-card--plain", styles.card)}>
          <Heading small={true}>Replay</Heading>
          <div className={styles.replayBox}>
            <Replay result={result} />
          </div>
        </section>
      </div>
    </Screen>
  );
}

/** The two comparison blocks: Gutentype's histograms with 100+ lessons, otherwise one plain status line. */
function ReportComparison({
  comparison,
  speed,
  accuracy,
}: {
  readonly comparison: Comparison;
  readonly speed: number;
  readonly accuracy: number;
}): ReactNode {
  const { formatPercents } = useIntlNumbers();
  switch (comparison.kind) {
    case "loading":
      return (
        <p className="gt-notice">
          Loading the comparison with other Gutentype lessons.
        </p>
      );
    case "unavailable":
      return (
        <p className="gt-notice">
          The comparison with other Gutentype lessons could not be loaded.
        </p>
      );
    case "not-enough":
      return (
        <p className="gt-notice">
          Not enough data yet to compare you with other Gutentype lessons.
        </p>
      );
    case "ready": {
      const pSpeed = comparison.speed.cdf(speed);
      const pAccuracy = comparison.accuracy.cdf(
        comparison.accuracy.scale(accuracy),
      );
      return (
        <>
          <section className={clsx("gt-card gt-card--plain", styles.card)}>
            <Heading small={true}>Relative speed</Heading>
            <div className={styles.chartBox}>
              <SpeedHistogram
                distribution={comparison.speed}
                thresholds={[{ label: "Speed", value: speed }]}
                width="100%"
                height="15rem"
              />
            </div>
            <p className="gt-hint">
              <Name>
                Faster than <Value value={formatPercents(pSpeed)} /> of the
                Learn lessons typed on Gutentype in the last {comparison.days}{" "}
                days.
              </Name>{" "}
              <Name>
                You are in the top <Value value={formatPercents(top(pSpeed))} />
                .
              </Name>
            </p>
          </section>

          <section className={clsx("gt-card gt-card--plain", styles.card)}>
            <Heading small={true}>Relative accuracy</Heading>
            <div className={styles.chartBox}>
              <AccuracyHistogram
                distribution={comparison.accuracy}
                thresholds={[{ label: "Accuracy", value: accuracy }]}
                width="100%"
                height="15rem"
              />
            </div>
            <p className="gt-hint">
              <Name>
                More accurate than <Value value={formatPercents(pAccuracy)} />{" "}
                of the Learn lessons typed on Gutentype in the last{" "}
                {comparison.days} days.
              </Name>{" "}
              <Name>
                You are in the top{" "}
                <Value value={formatPercents(top(pAccuracy))} />.
              </Name>
            </p>
          </section>
        </>
      );
    }
  }
}

function top(value: number) {
  return Math.max(0, 1 - value); // Takes care of negative zero.
}

// ISC-74 marker: replacements-check.sh finds it in the built bundle.
ReportScreen.displayName = "GutentypeReportScreen";
