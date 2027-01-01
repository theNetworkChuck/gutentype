import {
  type BibleView,
  ContinueLink,
  versePath,
  yearOnward,
} from "@gutentype/challenge";
import {
  type BookInfo,
  drillPath,
  GutentypePaths,
  gutentypeProps,
  learnKeysPath,
  type Pack,
} from "@gutentype/content";
import {
  type ChapterLocation,
  compare,
  type Comparison,
  type CostlyWord,
  costlyWords,
  finishedChapters,
  type History,
  type Mark,
  type Pair,
  scoreMoves,
  scoreOver,
  type ScoreSpan,
  type Typing,
  typingsIn,
  type Way,
} from "@gutentype/engine";
import { Sym } from "@gutentype/ink";
import { useSettings } from "@keybr/settings";
import { clsx } from "clsx";
import {
  type CSSProperties,
  type ReactNode,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link } from "react-router";
import {
  missText,
  percentText,
  readCopy,
  resultText,
  speedText,
} from "../copy.ts";
import * as styles from "../Read.module.less";
import { useHistory } from "../use-history.ts";
import { ChapterMark } from "./ReadMark.tsx";

/** What a finished chapter's result says (ISC-193), every number of it from the history. */
export type ChapterOutcome = {
  /** One typing for each verse, in verse order. */
  readonly typings: readonly Typing[];
  readonly numbers: Pair;
  /** In total. Null where a verse does not know its own. */
  readonly missed: number | null;
  /** Against everything else typed before the chapter was finished. Null where there is nothing. */
  readonly compared: Comparison | null;
  readonly span: ScoreSpan | null;
  /** Against the verses that it pushed out of the score. Null where it pushed out none. */
  readonly replaced: Comparison | null;
  /** Nothing has been typed since. */
  readonly latest: boolean;
  /** The dearest first. */
  readonly words: readonly CostlyWord[];
};

/**
 * Worked out from the history as it stood when the chapter was finished, so that it says the same whenever it is asked.
 * Null where the history has none of the chapter: typed on a touch screen, or in another translation.
 */
export function chapterOutcome(
  history: History,
  place: ChapterLocation,
): ChapterOutcome | null {
  const typings = typingsOf(history, place);
  if (typings.length === 0) return null;
  const end = Math.max(...typings.map(({ index }) => index));
  const then = { ...history, typings: history.typings.slice(0, end + 1) };
  const own = new Set(typingsIn(then, place));
  const count = typings.length;
  const moves = scoreMoves(then);
  const first = Math.min(...typings.map(({ index }) => index));
  const sum = (of: (typing: Typing) => number) =>
    typings.reduce((total, typing) => total + of(typing), 0);
  return {
    typings,
    numbers: {
      speed: sum(({ speed }) => speed) / count,
      accuracy: sum(({ accuracy }) => accuracy) / count,
    },
    missed: typings.some(({ missed }) => missed == null)
      ? null
      : sum(({ missed }) => missed!),
    compared: compare(
      typings,
      then.typings.filter((typing) => !own.has(typing)),
    ),
    span: scoreOver(then, typings),
    // The same verses that `scoreOver` counts as pushed out: none of the run's own.
    replaced: compare(
      typings,
      typings
        .flatMap(({ index }) => moves[index].out ?? [])
        .filter(({ index }) => index < first),
    ),
    latest: end === history.typings.length - 1,
    words: costlyWords(typings, then),
  };
}

function typingsOf(
  history: History,
  place: ChapterLocation,
): readonly Typing[] {
  const finished = finishedChapters(history).find(
    ({ pack, book, chapter }) =>
      pack === place.pack && book === place.book && chapter === place.chapter,
  );
  if (finished != null) return finished.typings;
  // Finished only together with another translation, or with a verse typed on a touch screen: the verses there are.
  const latest = new Map(
    typingsIn(history, place).map((typing) => [typing.verse, typing]),
  );
  return [...latest.values()].sort((a, b) => a.verse - b.verse);
}

/** The result above a finished chapter's verses, with the texts that a verse without a keystroke record needs. */
export function ChapterResult({
  pack,
  info,
  chapter,
  typed,
  bible,
  arrived,
  mark,
  otherwise,
}: {
  readonly pack: Pack;
  readonly info: BookInfo;
  readonly chapter: number;
  /** How many of its verses have a row in this translation. */
  readonly typed: number;
  readonly bible: BibleView;
  /** Its last verse has just been typed, at the far end of the page. */
  readonly arrived: boolean;
  /** What the chapter is typed for, if anything. */
  readonly mark: Mark | null;
  /** Shown where the history has none of the chapter. */
  readonly otherwise: ReactNode;
}): ReactNode {
  // Until it is all there, the texts too, no number is shown.
  const { history, pending } = useHistory({ texts: true });
  const outcome = useMemo(
    () =>
      pending
        ? null
        : chapterOutcome(history, { pack: pack.id, book: info.id, chapter }),
    [pending, history, pack, info, chapter],
  );
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (!arrived) return;
    const show = () => {
      ref.current?.scrollIntoView?.({ block: "start", behavior: "instant" });
    };
    // Not on a button: the next key may be one more letter.
    ref.current?.focus({ preventScroll: true });
    show();
    // The typed verse has just left the page, and the browser may still put the scroll back to where that was.
    const frame = requestAnimationFrame(show);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [arrived]);
  const words = outcome?.words.length ?? 0;
  return (
    <section
      ref={ref}
      className={styles.result}
      aria-label={readCopy.resultLabel(info.name, chapter)}
      tabIndex={-1}
      data-gt="chapter-result"
    >
      <div role="status">
        <h2 className={styles.resultTitle} data-gt-mark="done">
          <Sym name="tick" />
          {readCopy.chapterDone(info.name, chapter)}
        </h2>
      </div>
      {outcome != null ? (
        <OutcomeView
          outcome={outcome}
          name={readCopy.chapterTitle(info.name, chapter)}
          typed={typed}
          mark={mark}
        />
      ) : (
        !pending && otherwise
      )}
      <div className={styles.resultActions}>
        {words > 0 && (
          <Link
            className="gt-btn gt-btn--main gt-btn--lg"
            to={drillPath({
              kind: "words",
              pack: pack.id,
              book: info.id,
              chapter,
            })}
            data-gt="drill-words"
          >
            {readCopy.drillWords(words)}
          </Link>
        )}
        <GoOn info={info} chapter={chapter} bible={bible} main={words === 0} />
      </div>
    </section>
  );
}

/**
 * On to the next part of the day for someone in Bible in a Year (ISC-219). Else to the next chapter of the book, at the
 * verse every page names; with none left in it, to wherever that verse is.
 */
function GoOn({
  info,
  chapter,
  bible,
  main,
}: {
  readonly info: BookInfo;
  readonly chapter: number;
  readonly bible: BibleView;
  readonly main: boolean;
}): ReactNode {
  const { settings } = useSettings();
  const { next, pending, count } = bible;
  const onward = yearOnward(
    bible,
    settings.get(gutentypeProps.year),
    info.id,
    chapter,
  );
  const to =
    onward != null
      ? { book: count.pack.book(onward.part.book)!, ...onward.at }
      : next;
  if (pending || to == null || (onward == null && to.book.id !== info.id)) {
    return <ContinueLink view={bible} className={styles.resumeBtn} />;
  }
  return (
    <Link
      className={clsx("gt-btn gt-btn--lg", main && "gt-btn--main")}
      to={versePath(to.book.id, to.chapter, to.verse)}
      data-gt="continue"
    >
      {readCopy.goOn(to.book.name, to.chapter, to.verse)}
    </Link>
  );
}

/** The numbers and the sentences, from what was worked out alone. */
export function OutcomeView({
  outcome,
  name,
  typed,
  mark = null,
}: {
  readonly outcome: ChapterOutcome;
  /** `Acts 13`. */
  readonly name: string;
  readonly typed: number;
  readonly mark?: Mark | null;
}): ReactNode {
  const { typings, numbers, compared, span } = outcome;
  const usual = compared?.before ?? null;
  return (
    <>
      <div className={styles.resultSay}>
        <p className={styles.plain} data-gt="result-sentence">
          {resultText.how(compared, outcome.missed, typings.length)}
        </p>
        {typings.length < typed && (
          <p className={styles.small}>
            {resultText.leftOut(typings.length, typed)}
          </p>
        )}
      </div>
      <div className={styles.two}>
        <Stat
          name={readCopy.speed}
          value={speedText(numbers.speed)}
          usual={usual && resultText.usual("speed", usual)}
          way={compared?.speed.way}
          words={resultText.speedWay}
        />
        <Stat
          name={readCopy.keysRight}
          value={percentText(numbers.accuracy)}
          usual={usual && resultText.usual("accuracy", usual)}
          way={compared?.accuracy.way}
          words={resultText.accuracyWay}
        />
      </div>
      {mark != null && <ChapterMark mark={mark} numbers={numbers} />}
      <VerseBars typings={typings} name={name} usual={usual?.speed ?? null} />
      {span != null && <ScoreMoved span={span} outcome={outcome} />}
      <Words outcome={outcome} name={name} />
    </>
  );
}

function Stat({
  name,
  value,
  usual,
  way,
  words,
}: {
  readonly name: string;
  readonly value: string;
  readonly usual: string | null;
  readonly way: Way | undefined;
  readonly words: Readonly<Record<Way, string>>;
}): ReactNode {
  return (
    <div>
      <h3>{name}</h3>
      <p className={styles.big}>{value}</p>
      {way != null && <WayWords way={way}>{words[way]}</WayWords>}
      <p className={styles.small}>{usual ?? resultText.noUsual}</p>
    </div>
  );
}

/** Which way something went: a shape, and always the words beside it. */
function WayWords({
  way,
  children,
}: {
  readonly way: Way;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <span className={styles.way} data-way={way}>
      {way === "same" ? (
        <span className={styles.dash} aria-hidden="true" />
      ) : (
        <Sym name={way} />
      )}
      {children}
    </span>
  );
}

/** How many of the verses with the most misses are marked. */
const marked = 3;

/** A bar for every verse. The verse list under it has the same numbers in words, so a screen reader skips the bars. */
function VerseBars({
  typings,
  name,
  usual,
}: {
  readonly typings: readonly Typing[];
  readonly name: string;
  readonly usual: number | null;
}): ReactNode {
  const [at, setAt] = useState<Typing | null>(null);
  const worst = [...typings]
    .filter(({ missed }) => missed != null && missed > 0)
    .sort((a, b) => b.missed! - a.missed!)
    .slice(0, marked);
  const top = Math.max(usual ?? 0, ...typings.map(({ speed }) => speed));
  const share = (speed: number) => (top > 0 ? speed / top : 0);
  // Room for a number of three figures on a phone.
  const step = typings.length > 100 ? 20 : 10;
  const verseName = ({ verse }: Typing) => `${name}:${verse}`;
  return (
    <div className={styles.bars} data-gt="verse-bars">
      <h3 className={styles.barsName}>
        {resultText.verseByVerse}
        {usual != null && (
          <span>
            <i className={styles.usualKey} aria-hidden="true" />
            {resultText.usualSpeed}
          </span>
        )}
        {worst.length > 0 && (
          <span>
            <Sym name="down" />
            {resultText.mostMisses}
          </span>
        )}
      </h3>
      <div
        className={styles.plot}
        aria-hidden="true"
        onPointerLeave={() => {
          setAt(null);
        }}
      >
        {typings.map((typing, i) => (
          <span
            key={typing.verse}
            className={styles.bar}
            data-verse={typing.verse}
            data-worst={worst.includes(typing) || undefined}
            style={{ "--share": share(typing.speed) } as CSSProperties}
            onPointerEnter={() => {
              setAt(typing);
            }}
          >
            {worst.includes(typing) && <b>{typing.missed}</b>}
            <i />
            {(i === 0 || typing.verse % step === 0) && (
              <small>{typing.verse}</small>
            )}
          </span>
        ))}
        {usual != null && (
          <span
            className={styles.usualLine}
            data-gt="usual-line"
            style={{ "--share": share(usual) } as CSSProperties}
          />
        )}
      </div>
      <p className={styles.barAt} data-gt="most-misses">
        {at != null
          ? resultText.verseAt(verseName(at), at)
          : worst.length > 0
            ? resultText.worst(
                worst.map((typing) => [verseName(typing), typing.missed!]),
              )
            : typings.every(({ missed }) => missed === 0)
              ? resultText.noMisses
              : resultText.missesUnknown}
      </p>
    </div>
  );
}

function ScoreMoved({
  span,
  outcome: { replaced, compared, latest },
}: {
  readonly span: ScoreSpan;
  readonly outcome: ChapterOutcome;
}): ReactNode {
  const { from, to } = span;
  const by = from == null ? 0 : to - from;
  return (
    <div className={styles.resultPart} data-gt="score-moved">
      <h3 className={styles.partTitle}>
        {resultText.score(from, to, latest)}
        {from != null && (
          <WayWords way={by > 0 ? "up" : by < 0 ? "down" : "same"}>
            {resultText.moved(by)}
          </WayWords>
        )}
      </h3>
      <p className={styles.plain}>
        {resultText.why(span, replaced, compared)}{" "}
        <Link className={styles.lk} to={GutentypePaths.learnScore}>
          {resultText.whyLink}
        </Link>
      </p>
    </div>
  );
}

function Words({
  outcome: { typings, words },
  name,
}: {
  readonly outcome: ChapterOutcome;
  readonly name: string;
}): ReactNode {
  const recorded = typings.filter(({ record }) => record != null).length;
  return (
    <div className={styles.resultPart} data-gt="costly-words">
      <h3 className={styles.partTitle}>{resultText.words}</h3>
      {recorded === 0 ? (
        <p className={styles.plain}>
          {resultText.noKeys}{" "}
          <Link className={styles.lk} to={learnKeysPath}>
            {resultText.keepKeys}
          </Link>
        </p>
      ) : (
        <>
          {recorded < typings.length && (
            <p className={styles.small}>
              {resultText.someKeys(recorded, typings.length)}
            </p>
          )}
          {words.length === 0 ? (
            <p className={styles.plain}>{resultText.noWords}</p>
          ) : (
            <ol className={styles.words}>
              {words.map((word) => (
                <li key={`${word.verse}:${word.phrase.start}`}>
                  <p>
                    <PhraseText phrase={word.phrase} />
                  </p>
                  <small>
                    {missText(word.misses)}, {resultText.lost(word.lost)}
                  </small>
                  <small className={styles.quiet}>
                    {name}:{word.verse}
                  </small>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </div>
  );
}

function PhraseText({
  phrase: { text, mark },
}: Pick<CostlyWord, "phrase">): ReactNode {
  const chars = [...text]; // The marks count code points.
  const part = (from: number, to?: number) => chars.slice(from, to).join("");
  return (
    <>
      {part(0, mark[0])}
      <mark className={styles.word}>{part(...mark)}</mark>
      {part(mark[1])}
    </>
  );
}
