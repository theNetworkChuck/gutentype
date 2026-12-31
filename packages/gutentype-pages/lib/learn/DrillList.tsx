import { drillPath } from "@gutentype/content";
import {
  cleanRuns,
  type Drill,
  drilledSince,
  type DrilledThing,
  type DrillRequest,
  type DrillStore,
  drillStore,
} from "@gutentype/engine";
import { Sym } from "@gutentype/ink";
import {
  type ReactNode,
  useEffect,
  useMemo,
  useSyncExternalStore,
} from "react";
import { Link } from "react-router";
import { type Coach } from "./coach.ts";
import {
  chapterText,
  dayText,
  directionOf,
  oneDecimal,
  plural,
  speedText,
  verseText,
  wpmOf,
} from "./format.ts";
import { WayMark } from "./WayMark.tsx";
import * as styles from "./Ways.module.less";
import * as work from "./Work.module.less";
import {
  drillMaker,
  hasKeystrokes,
  lastChapter,
  NoKeystrokes,
} from "./work-parts.tsx";

/** The drills there are to do, and what was drilled with how it has gone in Read since (ISC-200). */
export function DrillList({
  coach: { view, lesson, today },
  store = drillStore,
}: {
  readonly coach: Pick<Coach, "view" | "lesson" | "today">;
  readonly store?: DrillStore;
}): ReactNode {
  const { history, owner } = view;
  useEffect(() => {
    void store.load(owner);
  }, [store, owner]);
  const read = () => store.view(owner);
  const { results } = useSyncExternalStore(store.subscribe, read, read);
  const things = useMemo(
    () => drilledSince(results, history),
    [results, history],
  );
  const drills = useMemo(() => {
    const last = lastChapter(history, lesson.corpus.pack);
    const requests: DrillRequest[] = [{ kind: "clean" }, { kind: "fast" }];
    if (last) requests.unshift({ kind: "words", ...last });
    return requests
      .map(drillMaker(history, lesson))
      .filter((drill) => drill != null);
  }, [history, lesson]);
  return (
    <>
      <section className={styles.part} data-gt="drill-list">
        <h3>Drills</h3>
        {!hasKeystrokes(history) && history.typings.length > 0 ? (
          <NoKeystrokes owner={owner} />
        ) : (
          drills.length === 0 && (
            <p className={work.plain}>
              Drills are made from the verses you type in Read, and there is
              none to make one from yet.
            </p>
          )
        )}
        {drills.length > 0 && <Drills drills={drills} />}
      </section>
      {things.length > 0 && <Drilled things={things} today={today} />}
    </>
  );
}

export function Drills({
  drills,
}: {
  readonly drills: readonly Drill[];
}): ReactNode {
  return (
    <ul className={styles.list}>
      {drills.map((drill) => {
        const [name, text] = drillWords(drill);
        return (
          <li key={drill.kind} data-gt="drill" data-kind={drill.kind}>
            <div className={styles.words}>
              <h4>{name}</h4>
              <p className={work.small}>{text}</p>
            </div>
            <Link
              className="gt-btn"
              to={drillPath(drill.request)}
              aria-label={`Start: ${name}`}
            >
              Start
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** A drill's name, and its pass mark with what it is set against. */
function drillWords(drill: Drill): readonly [name: string, text: string] {
  switch (drill.kind) {
    case "clean":
      return [
        `${verseText(drill)}, clean`,
        `You missed ${plural(drill.before.misses, "key")}. Pass: ${plural(drill.mostMisses, "miss", "misses")} at most.`,
      ];
    case "fast":
      return [
        `${verseText(drill)}, faster`,
        `You typed it at ${speedText(drill.before.speed)} words a minute. Pass: ${Math.round(wpmOf(drill.leastSpeed))} words a minute.`,
      ];
    case "words":
    case "spot":
      return [
        `${plural(drill.items.length, "word")} from ${chapterText(drill.items[0])}`,
        `Pass: ${drill.items.length === 1 ? "clean" : "each word clean"} ${cleanRuns} times in a row.`,
      ];
  }
}

/** How many drilled things are in view before the rest is asked for. */
const shown = 5;

export function Drilled({
  things,
  today,
}: {
  /** The latest drilled first. */
  readonly things: readonly DrilledThing[];
  readonly today: number;
}): ReactNode {
  const list = (part: readonly DrilledThing[]) => (
    <ul className={styles.list}>
      {part.map((thing) => (
        <DrilledItem key={keyOf(thing)} thing={thing} today={today} />
      ))}
    </ul>
  );
  return (
    <section className={styles.part} data-gt="drilled">
      <h3>What you have drilled</h3>
      {list(things.slice(0, shown))}
      {things.length > shown && (
        <details className={styles.more}>
          <summary>{things.length - shown} more</summary>
          {list(things.slice(shown))}
        </details>
      )}
    </section>
  );
}

const keyOf = ({ result, item }: DrilledThing) =>
  `${result.id}/${item.word}/${item.pack}/${item.book}/${item.chapter}/${item.verse}`;

function DrilledItem({
  thing: { result, item, times, since, change },
  today,
}: {
  readonly thing: DrilledThing;
  readonly today: number;
}): ReactNode {
  const { word, before, passed } = item;
  // A clean verse is about its misses, everything else about its speed first.
  const clean = result.request.kind === "clean";
  const speed = `${speedText(before.speed)} a minute before`;
  const misses = `${missesText(before.misses)} before`;
  return (
    <li data-gt="drilled-item">
      <div className={styles.words}>
        <h4>{word == null ? verseText(item) : `“${word}”`}</h4>
        <p className={styles.chapters}>
          <span>
            <Sym name={passed ? "tick" : "ring"} />{" "}
            {passed
              ? "Passed"
              : result.finished
                ? "Not passed that time"
                : "Left before it passed"}
            , drilled {dayText(result.at, today)}
          </span>
        </p>
        <p className={work.small} data-gt="in-read-since">
          {since == null || times === 0 ? (
            <>{clean ? misses : speed}. It has not come up in Read since.</>
          ) : clean ? (
            <>
              {misses}, {oneDecimalOrWhole(since.misses)} in Read since, typed{" "}
              {plural(times, "time")}.
            </>
          ) : (
            <>
              {speed}, {speedText(since.speed)} in Read since, typed{" "}
              {plural(times, "time")}. Misses each time:{" "}
              {oneDecimalOrWhole(before.misses)} before,{" "}
              {oneDecimalOrWhole(since.misses)} since.
            </>
          )}
        </p>
      </div>
      {since != null && times > 0 && (
        <Since clean={clean} before={before} since={since} change={change} />
      )}
    </li>
  );
}

/** Better or worse only where the engine finds a change beyond the person's own swing, with enough typing to tell. */
function Since({
  clean,
  before,
  since,
  change,
}: {
  readonly clean: boolean;
  readonly before: DrilledThing["item"]["before"];
  readonly since: NonNullable<DrilledThing["since"]>;
  readonly change: DrilledThing["change"];
}): ReactNode {
  if (change == null)
    return <WayMark direction="same">too little typing to tell</WayMark>;
  // The numbers as the page shows them, so that the word never contradicts them. Fewer misses is up.
  const shown = clean
    ? directionOf(tenths(before.misses) - tenths(since.misses))
    : directionOf(tenths(wpmOf(since.speed)) - tenths(wpmOf(before.speed)));
  const found = clean ? change.misses : change.speed;
  const direction = found === "same" ? "same" : shown;
  const words = clean
    ? { up: "fewer misses in Read", down: "more misses in Read" }
    : { up: "faster in Read", down: "slower in Read" };
  return (
    <WayMark direction={direction}>
      {direction === "same" ? "no clear change in Read" : words[direction]}
    </WayMark>
  );
}

const tenths = (value: number) => Math.round(value * 10);
const oneDecimalOrWhole = (value: number): string =>
  oneDecimal(value).replace(/\.0$/, "");
const missesText = (misses: number): string =>
  `${oneDecimalOrWhole(misses)} ${tenths(misses) === 10 ? "miss" : "misses"}`;
