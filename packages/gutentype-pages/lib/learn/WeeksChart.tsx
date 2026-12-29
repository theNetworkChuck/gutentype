import { clsx } from "clsx";
import { type ReactNode } from "react";
import * as styles from "./Engine.module.less";
import { dayName, type Week, weeksShown } from "./progress.ts";

/** Words a minute and keys right, a mark a week: a square on a full line, and a ring on a dashed one. */
export function WeeksChart({
  weeks,
}: {
  readonly weeks: readonly Week[];
}): ReactNode {
  const first = weeks[0].at;
  const x = ({ at }: Week) =>
    weeks.length === 1 ? 50 : ((at - first) / (weeksShown - 1 - first)) * 100;
  return (
    <div
      className={clsx("gt-card gt-card--plain", styles.weeks)}
      data-gt="learn-weeks"
    >
      <Plot kind="speed" name="Words a minute in Read" weeks={weeks} x={x} />
      <Plot kind="accuracy" name="Keys right in Read" weeks={weeks} x={x} />
      <div className={styles.weekNames} aria-hidden="true">
        {weeks.map((week) => (
          <span
            key={week.at}
            className={styles.weekName}
            style={{ insetInlineStart: `${x(week)}%` }}
          >
            {dayName(week.start)}
          </span>
        ))}
      </div>
    </div>
  );
}

const least = { speed: 6, accuracy: 2 } as const;

function Plot({
  kind,
  name,
  weeks,
  x,
}: {
  readonly kind: "speed" | "accuracy";
  readonly name: string;
  readonly weeks: readonly Week[];
  readonly x: (week: Week) => number;
}): ReactNode {
  const values = weeks.map((week) => week[kind]);
  const low = Math.min(...values);
  const high = Math.max(...values);
  // A small change stays small on the page.
  const span = Math.max(high - low, least[kind]);
  const y = (value: number) => 50 - ((value - (high + low) / 2) / span) * 100;
  return (
    <div>
      <p className={styles.plotName}>
        <svg className="gt-chart__key" viewBox="0 0 34 12" aria-hidden="true">
          {kind === "accuracy" ? (
            <>
              <path d="M0 6H22" className="gt-line--accuracy" />
              <circle cx="28" cy="6" r="4.5" className="gt-mark--accuracy" />
            </>
          ) : (
            <>
              <path d="M0 6H24" className="gt-line--speed" />
              <rect x="22" width="12" height="12" className="gt-mark--speed" />
            </>
          )}
        </svg>
        {name}
      </p>
      <ul className={styles.plot}>
        <li className={styles.lines} aria-hidden="true">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none">
            <path d="M0 0H100M0 50H100M0 100H100" className="gt-line--grid" />
            <path
              d={weeks
                .map(
                  (week, i) =>
                    `${i > 0 ? "L" : "M"}${x(week)} ${y(week[kind]).toFixed(1)}`,
                )
                .join("")}
              className={`gt-line--${kind}`}
            />
          </svg>
        </li>
        {weeks.map((week, i) => (
          <li
            key={week.at}
            tabIndex={0}
            className={clsx(
              styles.point,
              kind === "accuracy" && styles.pointAccuracy,
              (i === 0 || i === weeks.length - 1) && styles.pointEnd,
            )}
            style={{
              insetInlineStart: `${x(week)}%`,
              insetBlockStart: `${y(week[kind])}%`,
            }}
          >
            <i aria-hidden="true" />
            <span>
              <span className="gt-sr">Week of {dayName(week.start)}: </span>
              {Math.round(week[kind])}
              {kind === "accuracy" && "%"}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
