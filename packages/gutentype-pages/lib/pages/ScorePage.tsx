import { ScoreReadout, type ScoreView, useScore } from "@gutentype/challenge";
import { GutentypePaths } from "@gutentype/content";
import {
  type ScoreJump,
  scoreJumps,
  type ScoreMove,
  scoreMoves,
  type ScoreStanding,
  scoreStanding,
} from "@gutentype/engine";
import { BandAside, Heading, PageName } from "@gutentype/ink";
import { useHistory } from "@gutentype/read";
import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link } from "react-router";
import {
  countText,
  dayText,
  directionOf,
  moveText,
  percentText,
  plural,
  speedText,
  verseText,
} from "../learn/format.ts";
import { WayMark } from "../learn/WayMark.tsx";
import * as styles from "./ScorePage.module.less";

const ruleSentence =
  "Your score is the average speed of your latest 100 verses, cut down for missed keys; each new verse pushes out the oldest one.";

export type ScorePageViewProps = {
  readonly score: ScoreView;
  readonly moves: readonly ScoreMove[];
  readonly standing: ScoreStanding | null;
  readonly jumps: readonly ScoreJump[];
  readonly withoutRecord: number;
  readonly pending?: boolean;
  readonly today?: number;
};

/** `/learn/score`: the rule of the score, and what each verse did to it (ISC-195). */
export function ScorePage(): ReactNode {
  const view = useHistory();
  const score = useScore(view);
  const moves = useMemo(() => scoreMoves(view.history), [view.history]);
  const standing = useMemo(() => scoreStanding(view.history), [view.history]);
  const jumps = useMemo(() => scoreJumps(view.history), [view.history]);

  return (
    <ScorePageView
      score={score}
      moves={moves}
      standing={standing}
      jumps={jumps}
      withoutRecord={view.history.withoutRecord}
      pending={view.pending}
    />
  );
}

/** Presentational view of `/learn/score`, fed contract types directly for testing without engine bodies. */
export function ScorePageView({
  score,
  moves,
  standing,
  jumps,
  withoutRecord,
  pending = false,
  today,
}: ScorePageViewProps): ReactNode {
  const hasMoves = moves.length > 0 && standing != null;
  const full = moves.length > 100;
  const lastTen = useMemo(() => [...moves.slice(-10)].reverse(), [moves]);
  const odd = useMemo(
    () =>
      [...lastTen]
        .filter((move) => move.out != null && move.by < 0)
        .sort(
          (a, b) => a.by - b.by || (b.out?.speed ?? 0) - (a.out?.speed ?? 0),
        )[0] ?? null,
    [lastTen],
  );
  const beforeTenScore =
    moves.length > lastTen.length
      ? moves[moves.length - lastTen.length - 1].score
      : null;

  return (
    <div className="gt-wrap gt-main gt-stack" data-gt="learn-score">
      <PageName>Why your score moved</PageName>
      <BandAside>
        <ScoreReadout view={score} size="side" showBest={false} />
      </BandAside>

      {pending && !hasMoves ? (
        <p className="gt-lead" role="status" aria-busy="true">
          Reading your verses…
        </p>
      ) : !hasMoves ? (
        <section className={styles.sec}>
          <p className={styles.rule}>{ruleSentence}</p>
          <p className={styles.plain}>
            Nothing to show yet. Type a verse in Read on a keyboard to see your
            score here.
          </p>
        </section>
      ) : (
        <>
          <section className={styles.sec}>
            <p className={styles.rule}>
              {ruleSentence}
              {!full &&
                ` You have ${plural(moves.length, "verse")}, so nothing is pushed out yet.`}
            </p>
            <ScoreChart moves={moves} jumps={jumps} today={today} />
            <p className={styles.plain} data-gt="score-standing">
              {standing.before == null ? (
                <>
                  {countText(standing.score)}, from{" "}
                  {plural(standing.verses, "verse")}.
                </>
              ) : (
                <>
                  {countText(standing.score)} now,{" "}
                  {countText(standing.before.score)} on{" "}
                  {dayText(standing.before.finishedAt, today)}.{" "}
                  {standing.range != null ? (
                    <>
                      Since your first 100 verses it has stayed between{" "}
                      {countText(standing.range.low)} and{" "}
                      {countText(standing.range.high)}.
                    </>
                  ) : (
                    <>Rests on {plural(standing.verses, "verse")}.</>
                  )}
                </>
              )}
            </p>
            {withoutRecord > 0 && (
              <p className={styles.small} data-gt="score-without-record">
                Includes {plural(withoutRecord, "verse")} typed before keystroke
                records were kept.
              </p>
            )}
          </section>

          {jumps.length > 0 && (
            <section className={styles.sec} data-gt="score-jumps">
              <Heading>Verses that came out low</Heading>
              <p className={styles.plain}>
                These came out the furthest below your score at the time: slower
                than you type, or with more missed keys. Each took points off
                when it came in, and stops counting when it is pushed out. The
                verses that raised your score are not in this list.
              </p>
              <ol className={styles.jump}>
                {jumps.map((jump, index) => (
                  <li key={jump.move.typing.index}>
                    <b>{index + 1}</b>
                    <div>
                      <b>{verseText(jump.move.typing)}</b> counted at{" "}
                      {speedText(jump.move.typing.speed)} words a minute (
                      {percentText(jump.move.typing.accuracy)} right) on{" "}
                      {dayText(jump.move.typing.finishedAt, today)}
                      {jump.move.likelyStop ? " (likely a stop)" : ""}.{" "}
                      <WayMark direction={directionOf(jump.move.by)}>
                        {moveText(jump.move.by)}
                      </WayMark>
                      {jump.back != null ? (
                        <>
                          , then{" "}
                          <WayMark direction={directionOf(jump.back.by)}>
                            {moveText(jump.back.by)}
                          </WayMark>{" "}
                          when it left on{" "}
                          {dayText(jump.back.typing.finishedAt, today)}
                        </>
                      ) : (
                        " (still in your latest 100)"
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          )}

          <section className={styles.sec} data-gt="score-last-ten">
            <Heading>
              {moves.length < 10 ? "Your verses" : "Your last ten verses"}
            </Heading>
            {odd != null && odd.out != null && (
              <p className={styles.plain}>
                {verseText(odd.typing)} took {countText(Math.abs(odd.by))} off
                because it pushed out {verseText(odd.out)}, which you typed at{" "}
                {speedText(odd.out.speed)} with {percentText(odd.out.accuracy)}{" "}
                right.
              </p>
            )}
            <table className={styles.tb}>
              <thead>
                <tr>
                  <th scope="col">Verse</th>
                  <th scope="col">Typed at</th>
                  <th scope="col">{full ? "Pushed out" : ""}</th>
                  <th scope="col">Your score</th>
                </tr>
              </thead>
              <tbody>
                {lastTen.map((move) => (
                  <tr key={move.typing.index}>
                    <th scope="row">{verseText(move.typing)}</th>
                    <td>
                      {speedText(move.typing.speed)} a minute,{" "}
                      {percentText(move.typing.accuracy)}
                      {move.likelyStop && (
                        <span className={styles.stop} data-gt="likely-stop">
                          {" "}
                          · likely a stop
                        </span>
                      )}
                    </td>
                    <td>
                      {move.out != null && (
                        <>
                          <span className="gt-only-phone">pushed out </span>
                          {verseText(move.out)}: {speedText(move.out.speed)},{" "}
                          {percentText(move.out.accuracy)}
                        </>
                      )}
                    </td>
                    <td>
                      {move.typing.index === 0 ? (
                        <WayMark direction="same">
                          starts at {countText(move.score)}
                        </WayMark>
                      ) : (
                        <WayMark direction={directionOf(move.by)}>
                          {moveText(move.by)}
                        </WayMark>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {beforeTenScore != null && lastTen.length > 0 && (
              <p className={styles.small} data-gt="score-ten-sum">
                Over these {lastTen.length} verses: {countText(beforeTenScore)}{" "}
                to {countText(lastTen[0].score)}{" "}
                <WayMark
                  direction={directionOf(lastTen[0].score - beforeTenScore)}
                >
                  {moveText(lastTen[0].score - beforeTenScore)}
                </WayMark>
              </p>
            )}
          </section>
        </>
      )}

      <div className={styles.act}>
        <Link className="gt-btn" to={GutentypePaths.learn}>
          Back to Learn
        </Link>
      </div>
    </div>
  );
}

/** Before there is a page to measure. */
const USUAL_WIDTH = 860;
/** Narrower than this, only the verses that came in are numbered: there is no room for the ones that left. */
const NARROW_WIDTH = 600;
const CHART_H = 260;
const CHART_L = 42;
const CHART_R = 12;
const CHART_TOP = 26;
const CHART_BOTTOM = 26;
const MAX_PATH_POINTS = 1200;
/** The side of a numbered square. */
const FLAG = 18;
/** The width of a letter of the chart's text, 0.6 of its 13 pixels. */
const LETTER = 7.8;

const n1 = (value: number) => value.toFixed(1);

function dayKey(at: number): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/** Downsample very large histories (up to 31,102 verses, ISC-207) while preserving endpoints. */
function sampleIndices(length: number): number[] {
  if (length <= MAX_PATH_POINTS) {
    return Array.from({ length }, (_, index) => index);
  }
  const buckets = Math.floor(MAX_PATH_POINTS / 2);
  const step = (length - 1) / buckets;
  const out = new Set<number>([0, length - 1]);
  for (let b = 0; b < buckets; b++) {
    const start = Math.floor(b * step);
    const end = Math.min(length - 1, Math.floor((b + 1) * step));
    out.add(start);
    out.add(end);
  }
  return [...out].sort((a, b) => a - b);
}

type Flag = {
  readonly key: string;
  readonly no: number;
  /** The middle of the square, and its top. */
  readonly fx: number;
  readonly fy: number;
};

/** The top nearest to the wanted one where a square covers no other and stays above the days. */
function freePlace(flags: readonly Flag[], fx: number, wanted: number): number {
  const lowest = CHART_H - CHART_BOTTOM - FLAG - 2;
  const top = Math.min(lowest, Math.max(4, wanted));
  const near = flags.filter((flag) => Math.abs(flag.fx - fx) < FLAG + 2);
  for (let off = 0; off < CHART_H; off += 2) {
    for (const fy of [top + off, top - off]) {
      if (
        fy >= 4 &&
        fy <= lowest &&
        near.every((flag) => Math.abs(flag.fy - fy) >= FLAG + 2)
      ) {
        return fy;
      }
    }
  }
  return top;
}

function ScoreChart({
  moves,
  jumps,
  today,
}: {
  readonly moves: readonly ScoreMove[];
  readonly jumps: readonly ScoreJump[];
  readonly today?: number;
}): ReactNode {
  const box = useRef<HTMLDivElement>(null);
  // Drawn at the width it has on the page and never scaled, so its words keep their size on a phone.
  const [width, setWidth] = useState(USUAL_WIDTH);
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
  const [pointed, setPointed] = useState<number | null>(null);
  const many = moves.length > 1;
  const currentIndex =
    pointed == null ? moves.length - 1 : Math.min(pointed, moves.length - 1);
  const current = moves[currentIndex];

  const layout = useMemo(() => {
    const scores = moves.map((m) => m.score);
    const steady = scores.length > 30 ? scores.slice(20) : scores;
    let min = Infinity;
    let max = -Infinity;
    for (const value of steady) {
      if (value < min) min = value;
      if (value > max) max = value;
    }
    const lo = Math.floor(min / 10) * 10 - 10;
    const hi = Math.max(lo + 20, Math.ceil(max / 10) * 10 + 10);
    const step = hi - lo > 200 ? 100 : 20;
    const ticks: number[] = [];
    for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) {
      ticks.push(t);
    }

    const x = (index: number) =>
      many
        ? CHART_L + (index / (moves.length - 1)) * (width - CHART_L - CHART_R)
        : (CHART_L + width - CHART_R) / 2;
    const y = (value: number) =>
      CHART_TOP +
      (1 - (Math.min(hi, Math.max(lo, value)) - lo) / (hi - lo)) *
        (CHART_H - CHART_TOP - CHART_BOTTOM);

    const days: { index: number; x: number; label: string | null }[] = [];
    let lastDay = "";
    let free = 0; // Where the next day has room to stand.
    for (let i = 0; i < moves.length; i++) {
      const key = dayKey(moves[i].typing.finishedAt);
      if (key === lastDay) continue;
      lastDay = key;
      const px = x(i);
      const label = dayText(moves[i].typing.finishedAt, today);
      const end = px + label.length * LETTER;
      const fits = px >= free && end <= width;
      if (fits) free = end + 12;
      days.push({ index: i, x: px, label: fits ? label : null });
    }

    const indices = sampleIndices(moves.length);
    const startAt = moves.length > 60 ? 20 : 0;
    const path = many
      ? indices
          .filter((i) => i >= startAt)
          .map(
            (i, pos) =>
              `${pos === 0 ? "M" : "L"}${n1(x(i))} ${n1(y(moves[i].score))}`,
          )
          .join("")
      : "";

    const indexByTyping = new Map<number, number>();
    for (let i = 0; i < moves.length; i++) {
      indexByTyping.set(moves[i].typing.index, i);
    }

    const flags: Flag[] = [];
    const place = (key: string, no: number, at: number, wanted: number) => {
      const fx = Math.min(
        width - CHART_R - FLAG / 2,
        Math.max(CHART_L + FLAG / 2, at),
      );
      flags.push({ key, no, fx, fy: freePlace(flags, fx, wanted) });
    };
    jumps.forEach((jump, idx) => {
      const no = idx + 1;
      const inPos = indexByTyping.get(jump.move.typing.index);
      if (inPos != null) {
        place(`in-${no}`, no, x(inPos), y(jump.move.score) + 10);
      }
      if (jump.back != null && width >= NARROW_WIDTH) {
        const outPos = indexByTyping.get(jump.back.typing.index);
        if (outPos != null) {
          place(`out-${no}`, no, x(outPos), y(jump.back.score) - 26);
        }
      }
    });

    return { ticks, x, y, days, path, flags };
  }, [moves, jumps, many, today, width]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!many) return;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      setPointed((prev) => Math.max(0, (prev ?? moves.length - 1) - 1));
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      setPointed((prev) =>
        Math.min(moves.length - 1, (prev ?? moves.length - 1) + 1),
      );
    } else if (event.key === "Home") {
      event.preventDefault();
      setPointed(0);
    } else if (event.key === "End") {
      event.preventDefault();
      setPointed(moves.length - 1);
    }
  };

  const onPointer = (event: PointerEvent<SVGSVGElement>) => {
    if (!many) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const px = ((event.clientX - rect.left) / rect.width) * width;
    const ratio = (px - CHART_L) / (width - CHART_L - CHART_R);
    const next = Math.max(
      0,
      Math.min(moves.length - 1, Math.round(ratio * (moves.length - 1))),
    );
    setPointed(next);
  };

  return (
    <div
      ref={box}
      className={styles.hist}
      tabIndex={0}
      role="group"
      aria-label="The score after every verse. Left and right arrows move from verse to verse."
      data-gt="score-chart"
      onKeyDown={onKeyDown}
    >
      <p className={styles.histName}>Your score after every verse</p>
      <svg
        className={styles.plot}
        viewBox={`0 0 ${width} ${CHART_H}`}
        aria-hidden="true"
        onPointerMove={onPointer}
        onPointerDown={onPointer}
      >
        {layout.ticks.map((tick) => (
          <g key={tick}>
            <path
              className={styles.gridLine}
              d={`M${CHART_L} ${n1(layout.y(tick))}H${width - CHART_R}`}
            />
            <text x={CHART_L - 7} y={n1(layout.y(tick) + 4)} textAnchor="end">
              {tick}
            </text>
          </g>
        ))}

        {layout.days.map((day) => (
          <g key={day.index}>
            {day.index > 0 && (
              <path
                className={styles.dayLine}
                d={`M${n1(day.x)} ${CHART_TOP}V${CHART_H - CHART_BOTTOM}`}
              />
            )}
            {day.label != null && (
              <text
                x={n1(day.x)}
                y={CHART_H - 5}
                textAnchor={many ? undefined : "middle"}
              >
                {day.label}
              </text>
            )}
          </g>
        ))}

        {many ? (
          <path className={styles.scoreLine} d={layout.path} />
        ) : (
          <circle
            className={styles.singleDot}
            cx={n1(layout.x(0))}
            cy={n1(layout.y(moves[0].score))}
            r={6}
          />
        )}

        {layout.flags.map((flag) => (
          <g key={flag.key} className={styles.flag}>
            <rect
              x={n1(flag.fx - FLAG / 2)}
              y={n1(flag.fy)}
              width={FLAG}
              height={FLAG}
            />
            <text x={n1(flag.fx)} y={n1(flag.fy + 13)}>
              {flag.no}
            </text>
          </g>
        ))}

        {pointed != null && (
          <g className={styles.crosshair}>
            <line
              x1={n1(layout.x(currentIndex))}
              x2={n1(layout.x(currentIndex))}
              y1={CHART_TOP}
              y2={CHART_H - CHART_BOTTOM}
            />
            <circle
              cx={n1(layout.x(currentIndex))}
              cy={n1(layout.y(current.score))}
              r={5}
            />
          </g>
        )}
      </svg>
      <p className={styles.at} aria-live="polite" data-gt="score-at">
        {pointed == null ? "Latest: " : ""}
        <b>{verseText(current.typing)}</b>,{" "}
        {dayText(current.typing.finishedAt, today)}.{" "}
        <b>{speedText(current.typing.speed)}</b> words a minute,{" "}
        <b>{percentText(current.typing.accuracy)}</b> right. Score{" "}
        <b>{countText(current.score)}</b>
      </p>
    </div>
  );
}
