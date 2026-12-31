import { drillPath, GutentypePaths } from "@gutentype/content";
import {
  type CoachSpot,
  type Doing,
  doing,
  type DrillRequest,
  type History,
  type HistoryView,
  isStop,
  type SpotCost,
  type SpotLevel,
  spotSearch,
  spotsListed,
  type Typing,
} from "@gutentype/engine";
import { Sym } from "@gutentype/ink";
import { type ScriptureLesson } from "@gutentype/lesson";
import {
  type ReactNode,
  useCallback,
  useMemo,
  useSyncExternalStore,
} from "react";
import { Link } from "react-router";
import { type Coach, type RowProps } from "./coach.ts";
import { CoachRow } from "./CoachRow.tsx";
import {
  chapterText,
  countText,
  dayText,
  percentText,
  plural,
  secondsText,
  speedText,
  type VersePlace,
  verseText,
} from "./format.ts";
import { WayMark } from "./WayMark.tsx";
import * as styles from "./Work.module.less";
import {
  drillMaker,
  hasKeystrokes,
  lastChapter,
  NoKeystrokes,
  stillReading,
} from "./work-parts.tsx";

/** A verse and how many keys were missed in it. */
export type WorstVerse = VersePlace & { readonly misses: number };

/** Keys right on the last day typed against everything before it, where it went down (ISC-189). */
export type KeysRight = {
  /** 0..1 */
  readonly was: number;
  readonly now: number;
  readonly before: Pick<SpotLevel, "from" | "to">;
  readonly day: Pick<SpotLevel, "from" | "to">;
  readonly isToday: boolean;
  readonly cost: SpotCost;
};

/** The verses a cost is counted over. */
const chapterVerses = 40;
/** What "lately" is, as in the score and the drills. */
const latest = 100;

/** What costs the most, dearest first, each with its own drill (ISC-189, ISC-191, ISC-192). */
export function RowWork({ coach, open, onToggle }: RowProps): ReactNode {
  const { view, lesson, today } = coach;
  const { history } = view;
  const worst = useMemo(() => worstVerse(history, lesson), [history, lesson]);
  const right = useMemo(
    () => keysRight(history, doing(history, today)),
    [history, today],
  );
  const spots = useSpots(view);
  return (
    <CoachRow
      row="work"
      line={workLine(coach, spots, worst, right)}
      open={open}
      onToggle={onToggle}
    >
      <WorkOn coach={coach} spots={spots} worst={worst} right={right} />
    </CoachRow>
  );
}

type Worst = {
  readonly verse: WorstVerse;
  /** Whether the clean drill is there for it. */
  readonly drill: boolean;
};

/** The verse the clean drill takes, so that the row and the drill name the same one. */
function worstVerse(history: History, lesson: ScriptureLesson): Worst | null {
  if (!hasKeystrokes(history)) return null;
  const drill = drillMaker(history, lesson)({ kind: "clean" });
  if (drill?.kind === "clean") {
    return { verse: { ...drill, misses: drill.before.misses }, drill: true };
  }
  const verse = mostMissed(history.typings.slice(-latest));
  return verse && { verse, drill: false };
}

function mostMissed(typings: readonly Typing[]): WorstVerse | null {
  let worst: WorstVerse | null = null;
  for (const { pack, book, chapter, verse, missed } of typings) {
    if (missed != null && missed >= (worst?.misses ?? 0)) {
      worst = { pack, book, chapter, verse, misses: missed };
    }
  }
  return worst;
}

/** Only where there is enough typing for a usual, and at least one more missed key a chapter. */
export function keysRight(
  history: History,
  now: Doing | null,
): KeysRight | null {
  const recent = history.typings.slice(-latest);
  if (recent.length < latest || !hasKeystrokes(history)) return null;
  const against = now?.todayAgainst;
  if (now == null || against?.accuracy.way !== "down") return null;
  const lengths = recent.flatMap(({ length }) => length ?? []);
  const misses = Math.round(
    (-against.accuracy.by * chapterVerses * sum(lengths)) / lengths.length,
  );
  if (!(misses >= 1)) return null;
  return {
    was: against.before.accuracy,
    now: against.now.accuracy,
    before: against.before,
    day: against.now,
    isToday: now.isToday,
    cost: { misses, ms: misses * timeOfAMiss(recent) },
  };
}

/** The milliseconds a missed key took over a key typed right, stops left out. */
function timeOfAMiss(typings: readonly Typing[]): number {
  const hit: number[] = [];
  const missed: number[] = [];
  for (const { record } of typings) {
    for (const { ms, wrong } of record?.keys.slice(1) ?? []) {
      if (!isStop(ms)) (wrong === undefined ? hit : missed).push(ms);
    }
  }
  return hit.length > 0 && missed.length > 0
    ? Math.max(0, sum(missed) / missed.length - sum(hit) / hit.length)
    : 0;
}

const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);

/**
 * How many milliseconds the page is held up at a time while the spots are worked out: too few to notice, and fewer while
 * the page is still reading, because each answer from the browser's storage waits for the part before it.
 */
const partMs = { reading: 6, read: 20 };

/**
 * The spots, or null until they are worked out. In a long history that takes long enough to hold the page up, and the
 * row is on it from the start, so there it is done in parts, with whatever else the page has to do between them.
 */
function useSpots({
  history,
  pending,
}: HistoryView): readonly CoachSpot[] | null {
  const part = pending ? partMs.reading : partMs.read;
  const search = useMemo(() => {
    const search = spotSearch(history);
    if (history.typings.length < latest) search.work(Infinity);
    return search;
  }, [history]);
  const subscribe = useCallback(
    (changed: () => void) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const next = () => {
        timer = setTimeout(() => {
          if (search.work(part)) changed();
          else next();
        });
      };
      if (search.found == null) next();
      return () => {
        clearTimeout(timer);
      };
    },
    [search, part],
  );
  const found = () => search.found;
  return useSyncExternalStore(subscribe, found, found);
}

type WorkItem =
  | { readonly ms: number; readonly right: KeysRight; readonly spot: null }
  | { readonly ms: number; readonly right: null; readonly spot: CoachSpot };

type WorkFound = {
  /** The verse that answers while there is too little typing to name a letter, a word or a pattern (ISC-191). */
  readonly early: Worst | null;
  /** What is worse, the dearest first. */
  readonly items: readonly WorkItem[];
};

/** What the row has to say, for its closed line and for what is under it, so that the two never disagree (ISC-184). */
function workFound(
  { typings, withoutRecord }: Pick<History, "typings" | "withoutRecord">,
  spots: readonly CoachSpot[],
  worst: Worst | null,
  right: KeysRight | null,
): WorkFound {
  const items: WorkItem[] = spots
    .filter((spot) => spot.open)
    .map((spot) => ({ ms: spot.cost.ms, right: null, spot }));
  if (right) items.unshift({ ms: right.cost.ms, right, spot: null });
  return {
    early:
      items.length === 0 && typings.length - withoutRecord < latest
        ? worst
        : null,
    items: items.sort((a, b) => b.ms - a.ms).slice(0, spotsListed),
  };
}

/** The first thing the open row says. */
function workLine(
  { view }: Coach,
  spots: readonly CoachSpot[] | null,
  worst: Worst | null,
  right: KeysRight | null,
): string {
  const { history } = view;
  if (!hasKeystrokes(history)) {
    return stillReading(view)
      ? "Reading your verses"
      : history.typings.length === 0
        ? "Nothing typed in Read yet"
        : "No keystrokes in this browser to say it from";
  }
  if (spots == null) return "Reading your verses";
  const { early, items } = workFound(history, spots, worst, right);
  if (early) {
    const { verse } = early;
    return `${verseText(verse)}, with ${plural(verse.misses, "missed key")}`;
  }
  if (items.length === 0) return "Nothing is worse than it was";
  const [first] = items;
  return first.spot
    ? `${first.spot.name}: ${costTexts(first.spot.cost)[0]} in a chapter`
    : `Keys right: ${moreMisses(first.right)} in a chapter than usual`;
}

function WorkOn({
  coach: { view, lesson, today },
  spots,
  worst,
  right,
}: {
  readonly coach: Coach;
  readonly spots: readonly CoachSpot[] | null;
  readonly worst: Worst | null;
  readonly right: KeysRight | null;
}): ReactNode {
  const { history, owner } = view;
  const next = useMemo(() => {
    const make = drillMaker(history, lesson);
    const last = lastChapter(history, lesson.corpus.pack);
    const words: DrillRequest | null = last && { kind: "words", ...last };
    if (words && make(words)) return words;
    return make({ kind: "clean" })?.request ?? null;
  }, [history, lesson]);
  if (!hasKeystrokes(history)) {
    return stillReading(view) ? (
      <p>Reading your verses.</p>
    ) : history.typings.length === 0 ? (
      <p className={styles.plain}>
        Nothing typed in Read yet.{" "}
        <Link to={GutentypePaths.read}>Type a verse</Link>, and this says what
        to work on.
      </p>
    ) : (
      <NoKeystrokes owner={owner} />
    );
  }
  if (spots == null) return <p>Reading your verses.</p>;
  return (
    <WorkList
      history={history}
      spots={spots}
      right={right}
      worst={worst}
      next={next}
      today={today}
    />
  );
}

/** Everything the open row says, from what the engine found. */
export function WorkList({
  history,
  spots,
  right,
  worst,
  next,
  today,
}: {
  readonly history: Pick<History, "typings" | "withoutRecord">;
  /** As `coachSpots` gives them. */
  readonly spots: readonly CoachSpot[];
  readonly right: KeysRight | null;
  readonly worst: Worst | null;
  /** The drill to offer where nothing is worse. */
  readonly next: DrillRequest | null;
  readonly today: number;
}): ReactNode {
  const { typings, withoutRecord } = history;
  const recorded = typings.length - withoutRecord;
  const closed = spots.filter((spot) => !spot.open).slice(0, spotsListed);
  const { early, items } = workFound(history, spots, worst, right);
  if (early) {
    return (
      <>
        <ol className={styles.list} data-gt="work-list" data-state="early">
          <WorstItem worst={early} alone={recorded === 1} />
        </ol>
        <p className={styles.small}>Rests on {plural(recorded, "verse")}.</p>
      </>
    );
  }
  return (
    <>
      {items.length === 0 ? (
        <NothingWorse next={next} />
      ) : (
        <ol className={styles.list} data-gt="work-list" data-state="spots">
          {items.map(({ right, spot }) =>
            spot ? (
              <SpotItem
                key={`${spot.spot.level}:${spot.spot.value}`}
                item={spot}
                today={today}
              />
            ) : (
              <KeysRightItem key="right" item={right} today={today} />
            ),
          )}
        </ol>
      )}
      {items.some(({ spot }) => spot && isCapital(spot)) && (
        <p className={styles.small}>
          A capital needs Shift, so it is only compared with your own capitals.
        </p>
      )}
      {closed.map((spot) => (
        <div
          key={`${spot.spot.level}:${spot.spot.value}`}
          className={styles.marked}
          data-gt="work-closed"
        >
          <Sym name="tick" />
          <p className={styles.small}>
            <b>{spot.name}: back to normal</b>
            {spot.closedAt != null && ` since ${dayText(spot.closedAt, today)}`}
            . {speedText(spot.now.speed)} words a minute now.
          </p>
        </div>
      ))}
      <p className={styles.small}>
        Rests on the keystrokes of {plural(recorded, "verse")}.
        {withoutRecord > 0 &&
          ` ${countText(withoutRecord)} more ${withoutRecord === 1 ? "has" : "have"} no keystrokes in this browser.`}
      </p>
    </>
  );
}

const isCapital = ({ spot: { level, value } }: CoachSpot): boolean =>
  level === "symbol" && (value === "capitals" || /^\p{Lu}$/u.test(value));

function Item({
  name,
  numbers,
  cost,
  request,
  drill = "Drill it",
}: {
  readonly name: string;
  readonly numbers: ReactNode;
  readonly cost: ReactNode;
  readonly request: DrillRequest | null;
  readonly drill?: string;
}): ReactNode {
  return (
    <li data-gt="work-item">
      <h3>{name}</h3>
      <div className={styles.was}>{numbers}</div>
      <p className={styles.cost} data-gt="work-cost">
        {cost}
      </p>
      {request && (
        <Link className="gt-btn" to={drillPath(request)}>
          {drill}
        </Link>
      )}
    </li>
  );
}

function SpotItem({
  item: { spot, name, against, was, now, cost, reason },
  today,
}: {
  readonly item: CoachSpot;
  readonly today: number;
}): ReactNode {
  const missedMore =
    percentText(now.missRate) !== percentText(was.missRate) &&
    now.missRate > was.missRate;
  const slower =
    speedText(now.speed) !== speedText(was.speed) && now.speed < was.speed;
  return (
    <Item
      name={name}
      numbers={
        <>
          {(slower || !missedMore) && (
            <ThenNow
              was={speedText(was.speed)}
              now={speedText(now.speed)}
              unit="a minute"
            />
          )}
          {missedMore && (
            <ThenNow
              was={percentText(was.missRate)}
              now={percentText(now.missRate)}
              unit="missed"
            />
          )}
          {/* Down also for more misses: it went worse, and the reason says how. */}
          <WayMark direction="down">{reason}</WayMark>
          <When
            was={was}
            now={now}
            today={today}
            wasName={
              against === "own-past" ? "Was" : "Your other typing of its kind"
            }
          />
        </>
      }
      cost={<Cost cost={cost} />}
      request={{ kind: "spot", spot }}
    />
  );
}

function KeysRightItem({
  item,
  today,
}: {
  readonly item: KeysRight;
  readonly today: number;
}): ReactNode {
  const { was, now, before, day, isToday } = item;
  return (
    <Item
      name="Keys right"
      numbers={
        <>
          <ThenNow was={percentText(was)} now={percentText(now)} />
          <WayMark direction="down">
            {isToday ? "today" : dayText(day.to, today)}, against your usual
          </WayMark>
          <When was={before} now={day} today={today} wasName="Was" />
        </>
      }
      cost={
        <>
          <b>{moreMisses(item)}</b> in a {chapterVerses}-verse chapter
        </>
      }
      request={{ kind: "clean" }}
      drill="Drill a clean verse"
    />
  );
}

function WorstItem({
  worst: { verse, drill },
  alone,
}: {
  readonly worst: Worst;
  readonly alone: boolean;
}): ReactNode {
  return (
    <Item
      name={verseText(verse)}
      numbers={
        <p className={styles.small}>
          {alone ? "Your only verse so far" : "Your verse with the most misses"}
        </p>
      }
      cost={
        <>
          <b>{plural(verse.misses, "missed key")}</b> in one verse
        </>
      }
      request={drill ? { kind: "clean" } : null}
      drill="Drill a clean verse"
    />
  );
}

function NothingWorse({
  next,
}: {
  readonly next: DrillRequest | null;
}): ReactNode {
  return (
    <>
      <div className={styles.marked} data-gt="work-nothing">
        <Sym name="tick" />
        <p className={styles.plain}>
          Nothing is worse than it was: no key, word or pattern.
        </p>
      </div>
      {next && (
        <div>
          <Link className="gt-btn" to={drillPath(next)}>
            {next.kind === "words"
              ? `Drill words from ${chapterText(next)}`
              : "Drill a clean verse"}
          </Link>
        </div>
      )}
    </>
  );
}

/** What it was, an arrow, and what it is now. */
function ThenNow({
  was,
  now,
  unit,
}: {
  readonly was: string;
  readonly now: string;
  readonly unit?: string;
}): ReactNode {
  return (
    <span className={styles.thenNow}>
      <span>
        <span className="gt-sr">was </span>
        {was}
      </span>
      <Sym name="right" />
      <span>
        <span className="gt-sr">now </span>
        <b>{now}</b>
      </span>
      {unit}
    </span>
  );
}

/** When each of the two was measured. */
function When({
  was,
  now,
  wasName,
  today,
}: {
  readonly was: Pick<SpotLevel, "from" | "to">;
  readonly now: Pick<SpotLevel, "from" | "to">;
  readonly wasName: string;
  readonly today: number;
}): ReactNode {
  const days = ({ from, to }: Pick<SpotLevel, "from" | "to">) => {
    const [first, last] = [dayText(from, today), dayText(to, today)];
    return first === last ? first : `${first} to ${last}`;
  };
  return (
    <span className={styles.small} data-gt="work-when">
      {wasName}: {days(was)}. Now: {days(now)}.
    </span>
  );
}

const moreMisses = ({ cost }: KeysRight): string =>
  plural(cost.misses, "more miss", "more misses");

/** The time, the missed keys, or both: what there is of a cost, never nothing. */
function costTexts({ ms, misses }: SpotCost): readonly string[] {
  const missed = Math.round(misses * 10) / 10;
  const slow = ms >= 50; // Less is 0 seconds as shown.
  return [
    ...(slow || missed === 0 ? [secondsText(ms)] : []),
    ...(missed > 0 ? [plural(missed, "missed key")] : []),
  ];
}

function Cost({ cost }: { readonly cost: SpotCost }): ReactNode {
  const [first, second] = costTexts(cost);
  return (
    <>
      <b>{first}</b>
      {second && (
        <>
          , with <b>{second}</b>
        </>
      )}{" "}
      in a {chapterVerses}-verse chapter
    </>
  );
}
