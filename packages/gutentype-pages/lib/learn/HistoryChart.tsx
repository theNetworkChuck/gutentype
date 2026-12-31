import { type History, type Pair, type Typing } from "@gutentype/engine";
import { Sym } from "@gutentype/ink";
import {
  type KeyboardEvent,
  memo,
  type PointerEvent,
  type ReactNode,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { dayStarts, type Scale, scaleOf } from "./chart-scale.ts";
import {
  dayText,
  oneDecimal,
  percentText,
  plural,
  speedText,
  verseText,
  wpmOf,
} from "./format.ts";
import * as styles from "./HistoryChart.module.less";

export type HistoryChartProps = {
  readonly history: History;
  /** `rolling(history, 10)` and `rolling(history, 100)`. */
  readonly tens: readonly Pair[];
  readonly hundreds: readonly Pair[];
  /** `newBests(history)`: the verses that were faster than every one before. */
  readonly marks: readonly number[];
  /** The fastest verse. */
  readonly best: Typing;
  /** When the page was opened. */
  readonly today: number;
};

type Kind = "speed" | "accuracy";

const names = { speed: "Words a minute", accuracy: "Keys right" } as const;

const valueOf = (kind: Kind, numbers: Pair): number =>
  kind === "speed" ? wpmOf(numbers.speed) : numbers.accuracy * 100;

const textOf = (kind: Kind, numbers: Pair): string =>
  kind === "speed" ? speedText(numbers.speed) : percentText(numbers.accuracy);

const left = 38;
const right = 10;
const top = 12;

/** Before there is a page to measure. */
const usualWidth = 860;

/**
 * Every verse since the first day, speed over accuracy (ISC-186). The arrow keys, or a pointer, move one reading line
 * through both plots, and the line under them says its verse, its date and its numbers.
 */
export function HistoryChart({
  history: { typings },
  tens,
  hundreds,
  marks,
  best,
  today,
}: HistoryChartProps): ReactNode {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(usualWidth);
  useLayoutEffect(() => {
    const chart = box.current!;
    const measure = () => {
      if (chart.clientWidth > 0) setWidth(chart.clientWidth);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(chart);
    return () => {
      observer.disconnect();
    };
  }, []);

  const last = typings.length - 1;
  const [chosen, choose] = useState<number | null>(null);
  const at = chosen == null ? null : Math.min(chosen, last);
  const read = (index: number) => {
    choose(Math.max(0, Math.min(last, index)));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    // Alt and an arrow is the browser's Back.
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
      return;
    const now = at ?? last;
    const to = {
      ArrowLeft: now - 1,
      ArrowRight: now + 1,
      PageUp: now - 10,
      PageDown: now + 10,
      Home: 0,
      End: last,
    }[event.key];
    if (to == null) return;
    event.preventDefault();
    read(to);
  };

  const days = useMemo(
    () => dayStarts(typings.map(({ finishedAt }) => finishedAt)),
    [typings],
  );
  const shared = { typings, tens, hundreds, width, days, today };
  const shown = typings[at ?? last];
  return (
    <div
      ref={box}
      className={styles.chart}
      role="group"
      tabIndex={0}
      aria-label="Every verse, speed and keys right. The left and right arrow keys move from verse to verse."
      data-gt="history-chart"
      onKeyDown={onKeyDown}
    >
      <PlotFrame
        {...shared}
        kind="speed"
        marks={marks}
        best={best}
        at={at}
        onRead={read}
      />
      <PlotFrame
        {...shared}
        kind="accuracy"
        marks={none}
        best={null}
        at={at}
        onRead={read}
      />
      <p className={styles.at} aria-live="polite" data-gt="history-at">
        {at == null && "Latest: "}
        <b>{verseText(shown)}</b>, {dayText(shown.finishedAt, today)}.{" "}
        <b>{speedText(shown.speed)}</b> words a minute,{" "}
        <b>{percentText(shown.accuracy)}</b> right
      </p>
    </div>
  );
}

const none: readonly number[] = [];

type PlotProps = {
  readonly kind: Kind;
  readonly typings: readonly Typing[];
  readonly tens: readonly Pair[];
  readonly hundreds: readonly Pair[];
  readonly width: number;
  readonly days: readonly number[];
  readonly marks: readonly number[];
  readonly best: Typing | null;
  readonly today: number;
};

/** One plot with its name, what is drawn in it in words, and the reading line. */
function PlotFrame({
  at,
  onRead,
  ...plot
}: PlotProps & {
  readonly at: number | null;
  readonly onRead: (index: number) => void;
}): ReactNode {
  const { kind, typings, tens, hundreds, width, marks } = plot;
  const count = typings.length;
  const { values, scale, off } = useMemo(() => {
    const values = typings.map((typing) => valueOf(kind, typing));
    const scale = scaleOf(
      values,
      kind === "speed" ? { least: 20 } : { least: 5, most: 100 },
    );
    const off = values.filter((value) => value < scale.low).length;
    return { values, scale, off };
  }, [typings, kind]);
  const place = useMemo(
    () => placeOf(kind, scale, count, width),
    [kind, scale, count, width],
  );
  const onPointer = (event: PointerEvent<SVGSVGElement>) => {
    const x = event.clientX - event.currentTarget.getBoundingClientRect().left;
    onRead(Math.round(((x - left) / (width - left - right)) * (count - 1)));
  };
  return (
    <div>
      <p className={styles.name}>
        {names[kind]}
        <span>
          <svg viewBox="0 0 26 12" aria-hidden="true">
            <path
              className={styles.dots}
              style={{ strokeWidth: 4, opacity: 1 }}
              d="M6 8h.01M13 4h.01M20 8h.01"
            />
          </svg>
          one verse
        </span>
        {count > 1 && (
          <span>
            <LineKey className={styles.ten} />
            last {Math.min(count, 10)} <b>{textOf(kind, tens[count - 1])}</b>
          </span>
        )}
        {count > 10 && (
          <span>
            <LineKey className={styles.hundred} />
            last {Math.min(count, 100)}{" "}
            <b>{textOf(kind, hundreds[count - 1])}</b>
          </span>
        )}
        {marks.length > 0 && (
          <span>
            <svg viewBox="0 0 26 12" aria-hidden="true">
              <circle className={styles.ring} cx="13" cy="6" r="4.5" />
            </svg>
            a new best
          </span>
        )}
        {off > 0 && (
          <span data-gt="off-chart">
            <Sym name="down" />
            {plural(off, "verse")} under {scale.low}
            {kind === "accuracy" && "%"}, off the chart
          </span>
        )}
      </p>
      <svg
        className={styles.plot}
        viewBox={`0 0 ${width} ${place.height}`}
        style={{ blockSize: `${place.height}px` }}
        data-plot={kind}
        data-points={count}
        aria-hidden="true"
        onPointerDown={onPointer}
        onPointerMove={onPointer}
      >
        <Plot {...plot} scale={scale} place={place} values={values} />
        {at != null && (
          <g className={styles.reading} data-gt="reading-line">
            <line x1={place.x(at)} x2={place.x(at)} y1={top} y2={place.floor} />
            <circle cx={place.x(at)} cy={place.y(values[at])} r="5" />
          </g>
        )}
      </svg>
    </div>
  );
}

const LineKey = ({ className }: { readonly className: string }): ReactNode => (
  <svg viewBox="0 0 26 12" aria-hidden="true">
    <path className={className} d="M1 6H25" />
  </svg>
);

type Place = {
  readonly height: number;
  /** Where the scale ends below. */
  readonly floor: number;
  readonly x: (index: number) => number;
  /** What is under the scale stands on the floor. */
  readonly y: (value: number) => number;
};

function placeOf(
  kind: Kind,
  { low, high }: Scale,
  count: number,
  width: number,
): Place {
  const small = width < 500;
  // The days stand under the lower plot, and the two share them.
  const [height, under] =
    kind === "speed" ? [small ? 210 : 250, 12] : [small ? 150 : 170, 26];
  const floor = height - under;
  const wide = width - left - right;
  return {
    height,
    floor,
    x: (index) => left + (count > 1 ? (index / (count - 1)) * wide : wide / 2),
    y: (value) =>
      top + (1 - (Math.max(low, value) - low) / (high - low)) * (floor - top),
  };
}

/** What does not move with the reading line. One path holds all the dots, so that a whole Bible of them stays quick. */
const Plot = memo(function Plot({
  kind,
  typings,
  tens,
  hundreds,
  width,
  days,
  marks,
  best,
  today,
  scale: { low, ticks },
  place: { floor, x, y },
  values,
}: PlotProps & {
  readonly scale: Scale;
  readonly place: Place;
  readonly values: readonly number[];
}): ReactNode {
  const count = values.length;
  const spot = (index: number, value: number) =>
    `${x(index).toFixed(1)} ${y(value).toFixed(1)}`;
  const line = (means: readonly Pair[], from: number) =>
    `M${means
      .slice(from)
      .map((mean, i) => spot(from + i, valueOf(kind, mean)))
      .join("L")}`;
  const radius = count === 1 ? 5 : count <= 100 ? 3 : width < 500 ? 1.3 : 2;
  const dots = values
    .map((value, i) => (value < low ? "" : `M${spot(i, value)}h.01`))
    .join("");
  const off = values
    .map((value, i) =>
      value < low ? `M${(x(i) - 5).toFixed(1)} ${floor - 8}h10l-5 8z` : "",
    )
    .join("");
  const { lines, labels } = daysShown(days, typings, x, width, today);
  return (
    <>
      {ticks.map((tick) => (
        <g key={tick}>
          <path
            className={styles.grid}
            d={`M${left} ${y(tick).toFixed(1)}H${width - right}`}
          />
          <text x={left - 7} y={y(tick) + 4} textAnchor="end">
            {tick}
          </text>
        </g>
      ))}
      <path
        className={styles.day}
        d={lines.map((at) => `M${at.toFixed(1)} ${top}V${floor}`).join("")}
      />
      {kind === "accuracy" &&
        labels.map(({ at, text }) => (
          <text
            key={at}
            x={at}
            y={floor + 21}
            textAnchor={count === 1 ? "middle" : undefined}
            data-day=""
          >
            {text}
          </text>
        ))}
      <path
        className={styles.dots}
        style={{ strokeWidth: 2 * radius }}
        d={dots}
        data-dots=""
      />
      {off !== "" && <path className={styles.off} d={off} data-off="" />}
      {count > 1 && (
        <path className={styles.ten} d={line(tens, 0)} data-line="10" />
      )}
      {/* The mean of the first few verses swings as they do, so the long line starts where it means something. */}
      {count > 10 && (
        <path
          className={styles.hundred}
          d={line(hundreds, count > 60 ? 20 : 0)}
          data-line="100"
        />
      )}
      {marks.map((index) => (
        <circle
          key={index}
          className={styles.ring}
          cx={x(index)}
          cy={y(values[index])}
          r="4.5"
          data-best={index}
        />
      ))}
      {best != null && count > 1 && (
        <BestLabel
          x={x(best.index)}
          y={y(values[best.index])}
          width={width}
          text={`best ${oneDecimal(values[best.index])}`}
        />
      )}
    </>
  );
});

function BestLabel({
  x,
  y,
  width,
  text,
}: {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly text: string;
}): ReactNode {
  const end = x > width - 130;
  return (
    <text
      className={styles.best}
      x={x + (end ? -9 : 9)}
      y={y + 4}
      textAnchor={end ? "end" : undefined}
    >
      {text}
    </text>
  );
}

/** A line and a date where each day begins, as many as there is room for. */
function daysShown(
  days: readonly number[],
  typings: readonly Typing[],
  x: (index: number) => number,
  width: number,
  today: number,
) {
  const lines: number[] = [];
  const labels: { readonly at: number; readonly text: string }[] = [];
  let free = -Infinity;
  for (const index of days) {
    const at = x(index);
    if (index > 0 && at - (lines.at(-1) ?? left) >= 6) lines.push(at);
    if (at < free) continue;
    const text = dayText(typings[index].finishedAt, today);
    const long = text.length * 7.3;
    if (at + long > width && labels.length > 0) break;
    labels.push({ at, text });
    free = at + long + 16;
  }
  return { lines, labels };
}
