import { useDailyGoal } from "@gutentype/challenge";
import {
  activePack,
  GutentypePaths,
  learnKeysPath,
  loadLearn,
  Pack,
} from "@gutentype/content";
import {
  cleanRuns,
  type Drill,
  type DrillBlocklist,
  type DrillNumbers,
  drillQuery,
  type DrillRequest,
  type DrillResult as KeptDrill,
  type DrillStore,
  drillStore,
  type History,
  makeDrill,
  type Owner,
  parseDrillQuery,
  passesVerse,
  startWords,
  type TypedVerse,
  typeWord,
  type VerseDrill,
  type VerseLocation,
  verseNumbers,
  type WordDrill,
  type WordRun,
  type WordState,
} from "@gutentype/engine";
import { BandAside, PageName, Sym } from "@gutentype/ink";
import { historyPatienceMs, readProgress, useHistory } from "@gutentype/read";
import { LoadingProgress } from "@keybr/pages-shared";
import { useSettings } from "@keybr/settings";
import { clsx } from "clsx";
import {
  type ReactNode,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { Link, useLocation, useNavigate } from "react-router";
import * as styles from "./Drill.module.less";
import {
  drillNoun,
  DrillResult,
  drillTitle,
  itemInWords,
  itemName,
  missesChange,
  missesText,
  NextChapter,
  speedChange,
} from "./DrillResult.tsx";
import { DrillTyping } from "./DrillTyping.tsx";
import { dayText, plural, speedText, verseText, wpmOf } from "./format.ts";
import { WayMark } from "./WayMark.tsx";

/** The engine's half of a drill: what is typed, and when it passes. */
export type DrillRules = {
  readonly makeDrill: typeof makeDrill;
  readonly typeWord: typeof typeWord;
  readonly passesVerse: typeof passesVerse;
};

const engineRules: DrillRules = { makeDrill, typeWord, passesVerse };

/** `/learn/drill`: the drill its address names, from the person's own typing in Read (ISC-198, ISC-199). */
export function DrillPage({
  rules = engineRules,
  store = drillStore,
}: {
  readonly rules?: DrillRules;
  readonly store?: DrillStore;
}): ReactNode {
  const { search } = useLocation();
  const { settings } = useSettings();
  useDailyGoal(settings, readProgress);
  const request = useMemo(
    () => parseDrillQuery(new URLSearchParams(search)),
    [search],
  );
  const active = activePack(settings);
  // The words of a chapter are drilled in the translation they were typed in.
  const pack =
    request?.kind === "words"
      ? ([...Pack.ALL].find(({ id }) => id === request.pack) ?? null)
      : active;
  return (
    <div
      className={clsx("gt-wrap gt-main gt-stack", styles.page)}
      data-gt="learn-drill"
    >
      <PageName>Drill</PageName>
      {request == null || pack == null ? (
        <Nothing>This address names no drill. Learn lists yours.</Nothing>
      ) : (
        <Requested
          key={`${pack.id}?${drillQuery(request)}`}
          request={request}
          pack={pack}
          active={active}
          rules={rules}
          store={store}
        />
      )}
    </div>
  );
}

function Nothing({ children }: { readonly children: ReactNode }): ReactNode {
  return (
    <>
      <p className="gt-lead" data-gt="drill-nothing">
        {children}
      </p>
      <BackToLearn />
    </>
  );
}

function BackToLearn({ main = false }: { readonly main?: boolean }): ReactNode {
  return (
    <div>
      <Link
        className={clsx("gt-btn", main && "gt-btn--main")}
        to={GutentypePaths.learn}
      >
        Back to Learn
      </Link>
    </div>
  );
}

/** The drills one person did in this browser, and whether they were read, or are taking too long to wait for. */
function useDrills(store: DrillStore, owner: Owner) {
  const { results } = useSyncExternalStore(
    store.subscribe,
    () => store.view(owner),
    () => store.view(owner),
  );
  const [read, setRead] = useState<{ readonly owner: Owner } | null>(null);
  useEffect(() => {
    let left = false;
    const done = () => {
      if (!left) setRead({ owner });
    };
    store.load(owner).then(done, done);
    const timer = window.setTimeout(done, historyPatienceMs);
    return () => {
      left = true;
      window.clearTimeout(timer);
    };
  }, [store, owner]);
  return { results, ready: read != null && read.owner === owner };
}

function useBlocklist(pack: Pack): DrillBlocklist | "failed" | null {
  const [blocked, setBlocked] = useState<DrillBlocklist | "failed" | null>(
    null,
  );
  useEffect(() => {
    let left = false;
    loadLearn(pack).then(
      ({ blocklist, divineNames }) => {
        if (!left) setBlocked({ pack: pack.id, blocklist, divineNames });
      },
      () => {
        if (!left) setBlocked("failed");
      },
    );
    return () => {
      left = true;
    };
  }, [pack]);
  return blocked;
}

type RequestedProps = {
  readonly request: DrillRequest;
  readonly pack: Pack;
  readonly active: Pack;
  readonly rules: DrillRules;
  readonly store: DrillStore;
};

function Requested({
  request,
  pack,
  active,
  rules,
  store,
}: RequestedProps): ReactNode {
  const { history, owner, pending } = useHistory({ texts: true });
  const { results, ready } = useDrills(store, owner);
  const blocked = useBlocklist(pack);
  const { search, hash } = useLocation();
  const navigate = useNavigate();
  const [made, setMade] = useState<{
    readonly drill: Drill | null;
    readonly history: History;
  } | null>(null);

  const mine = useMemo(() => {
    const query = drillQuery(request);
    return results.filter((result) => drillQuery(result.request) === query);
  }, [results, request]);
  // The address says which finished drill to show, so a reload finds it. Another account has none by that name.
  const shown = mine.find(({ id, finished }) => finished && `#${id}` === hash);
  const show = (id: string | null) => {
    void navigate({ search, hash: id ?? "" }, { replace: true });
  };

  // Made once: verses that arrive later do not change a drill that is being typed. With nothing to drill they may.
  if (
    !pending &&
    blocked != null &&
    blocked !== "failed" &&
    (made == null || (made.drill == null && made.history !== history))
  ) {
    setMade({ drill: rules.makeDrill(request, history, blocked), history });
  }

  if (ready && shown != null && !isVerse(request)) {
    return (
      <DrillResult
        result={shown}
        pack={active}
        onAgain={() => {
          show(null);
        }}
      />
    );
  }
  if (blocked === "failed") {
    return <Nothing>The drill could not be loaded. Try again later.</Nothing>;
  }
  if (!ready || made == null) {
    return (
      <>
        <LoadingProgress />
        <BackToLearn />
      </>
    );
  }
  const { drill } = made;
  if (drill == null) {
    return <NothingToDrill history={history} pack={pack} />;
  }
  const keep = (result: KeptDrill) => {
    void store.keep(owner, result);
  };
  return "items" in drill ? (
    <Words
      drill={drill}
      typeWord={rules.typeWord}
      last={mine.at(-1) ?? null}
      onKeep={keep}
      onDone={show}
    />
  ) : (
    <Verse
      drill={drill}
      passes={rules.passesVerse}
      result={shown ?? null}
      pack={active}
      onKeep={keep}
      onDone={show}
    />
  );
}

const isVerse = ({ kind }: DrillRequest) => kind === "clean" || kind === "fast";

/** Why there is no drill, and what brings one (ISC-192). */
function NothingToDrill({
  history: { typings, withoutRecord },
  pack,
}: {
  readonly history: History;
  readonly pack: Pack;
}): ReactNode {
  if (!typings.some((typing) => typing.pack === pack.id)) {
    return (
      <Nothing>
        A drill is made from the verses you type in Read, and this browser has
        none in this translation yet.
      </Nothing>
    );
  }
  return (
    <Nothing>
      There is nothing here to drill now.
      {withoutRecord > 0 && (
        <>
          {" "}
          This browser does not have the keystrokes of{" "}
          {plural(withoutRecord, "verse")} you typed.{" "}
          <Link to={learnKeysPath}>See where your keystrokes are</Link>
        </>
      )}
    </Nothing>
  );
}

const locationOf = ({
  pack,
  book,
  chapter,
  verse,
}: VerseLocation): VerseLocation => ({ pack, book, chapter, verse });

const counts = ["no", "one", "two", "three", "four", "five"];

function Words({
  drill,
  typeWord,
  last,
  onKeep,
  onDone,
}: {
  readonly drill: WordDrill;
  readonly typeWord: DrillRules["typeWord"];
  /** The latest drill of the same things. */
  readonly last: KeptDrill | null;
  readonly onKeep: (result: KeptDrill) => void;
  readonly onDone: (id: string) => void;
}): ReactNode {
  const [id] = useState(() => crypto.randomUUID());
  const [before] = useState(last);
  const [run, setRun] = useState<WordRun>(() => startWords(drill));
  const [go, setGo] = useState(0);
  const { request } = drill;
  const { words, at } = run;
  const now = at == null ? null : words[at];
  if (now == null) return null; // It is over, and its result is on its way to the page.
  const { item } = now;
  const noun = drillNoun(request);

  const handleFinish = (record: TypedVerse | null) => {
    setGo(go + 1);
    if (record == null) return; // Nothing can be said of it: the same phrase comes again, and no count moves.
    const next = typeWord(run, record.keys);
    const finished = next.at == null;
    setRun(next);
    // Kept as it goes, so that a drill left partway keeps what was passed.
    onKeep({
      id,
      at: Date.now(),
      request,
      finished,
      passed: finished && next.words.every(({ passed }) => passed),
      items: next.words.map(({ item, drilled, passed }) => ({
        ...locationOf(item),
        word: item.word,
        before: item.before,
        drilled,
        passed,
      })),
    });
    if (finished) onDone(id);
  };

  return (
    <>
      <BandAside>
        <p>{drillTitle(request)}</p>
      </BandAside>
      <div className={styles.words}>
        <div className="gt-stack">
          {now.sentBack && (
            <Notice sym="left" name="drill-back">
              <b>{itemInWords(request, item)} is back for another round.</b> A
              key in {noun === "word" ? "it" : "the marked part"} was missed, so
              its count starts again at 0.
            </Notice>
          )}
          {go === 0 && before != null && !before.finished && (
            <LeftPartway result={before} />
          )}
          <DrillTyping
            verse={item}
            text={item.phrase.text}
            mark={item.phrase.mark}
            go={go}
            aside={`${words.filter(({ passed }) => passed).length} of ${words.length} passed`}
            onFinish={handleFinish}
          />
          <p className={styles.plain} data-gt="drill-pass-mark">
            Type the marked {noun === "word" ? "word" : "part"} clean{" "}
            <b>{cleanRuns} times in a row</b> to pass it. A miss starts its
            count again.
          </p>
          <NoScore />
        </div>
        <aside
          aria-label={`The ${counts[words.length] ?? words.length} ${noun}s`}
        >
          <ol className={styles.list}>
            {words.map((state, i) => (
              <Standing
                key={i}
                name={itemName(request, state.item)}
                state={state}
                here={i === at}
              />
            ))}
          </ol>
        </aside>
      </div>
    </>
  );
}

/** One of the words beside the text: how far it is, as shapes and in words. */
function Standing({
  name,
  state: { clean, passed, sentBack },
  here,
}: {
  readonly name: string;
  readonly state: WordState;
  readonly here: boolean;
}): ReactNode {
  return (
    <li aria-current={here ? "step" : undefined} data-clean={clean}>
      <b>{name}</b>
      <span
        className={styles.pips}
        role="img"
        aria-label={`${clean} of ${cleanRuns} clean in a row`}
      >
        {Array.from({ length: cleanRuns }, (_, i) => (
          <i key={i} data-on={i < clean ? "" : undefined}>
            {i < clean && <Sym name="tick" />}
          </i>
        ))}
      </span>
      <small>
        {passed
          ? "passed"
          : sentBack
            ? "sent back for another round"
            : here
              ? "you are here"
              : "to come"}
      </small>
    </li>
  );
}

function LeftPartway({ result }: { readonly result: KeptDrill }): ReactNode {
  const { items, at, request } = result;
  const passed = items.filter((item) => item.passed);
  return (
    <Notice sym="half" name="drill-left">
      <b>Your drill on {dayText(at)} was not finished.</b> {passed.length} of{" "}
      {plural(items.length, drillNoun(request))} passed
      {passed.length > 0 &&
        `: ${passed.map((item) => itemInWords(request, item)).join(", ")}`}
      . This one starts from the beginning.
    </Notice>
  );
}

function Verse({
  drill,
  passes,
  result,
  pack,
  onKeep,
  onDone,
}: {
  readonly drill: VerseDrill;
  readonly passes: DrillRules["passesVerse"];
  /** The last time it was typed here, also before a reload. */
  readonly result: KeptDrill | null;
  readonly pack: Pack;
  readonly onKeep: (result: KeptDrill) => void;
  readonly onDone: (id: string) => void;
}): ReactNode {
  const [go, setGo] = useState(0);
  const { request, before, text, finishedAt } = drill;
  const clean = drill.kind === "clean";

  const handleFinish = (record: TypedVerse | null) => {
    setGo(go + 1);
    if (record == null) return; // Nothing can be said of it: the same verse comes again.
    const { speed, missed } = verseNumbers(record);
    const drilled: DrillNumbers = { speed, misses: missed };
    const passed = passes(drill, drilled);
    // Each time through is a drill of its own, so a later try never takes a pass away.
    const id = crypto.randomUUID();
    onKeep({
      id,
      at: Date.now(),
      request,
      finished: true,
      passed,
      items: [{ ...locationOf(drill), word: null, before, drilled, passed }],
    });
    onDone(id);
  };

  return (
    <>
      <BandAside>
        <p>
          {verseText(drill)}, {clean ? "clean" : "faster"}
        </p>
      </BandAside>
      <div className={clsx("gt-chapter gt-stack", styles.verse)}>
        {result != null && <VerseResult result={result} drill={drill} />}
        <DrillTyping
          verse={drill}
          text={text}
          go={go}
          aside={`${
            clean
              ? plural(before.misses, "miss", "misses")
              : speedText(before.speed)
          } on ${dayText(finishedAt)}`}
          passMark={
            drill.kind === "clean"
              ? `Pass: ${plural(drill.mostMisses, "miss", "misses")} at most`
              : `Pass: ${wpmOf(drill.leastSpeed)} words a minute`
          }
          onFinish={handleFinish}
        />
        <NoScore />
        <div className={styles.actions}>
          <Link
            className={clsx("gt-btn", result?.passed && "gt-btn--main")}
            to={GutentypePaths.learn}
          >
            Back to Learn
          </Link>
          {result != null && <NextChapter pack={pack} main={false} />}
        </div>
      </div>
    </>
  );
}

function VerseResult({
  result: { passed, items, request },
  drill,
}: {
  readonly result: KeptDrill;
  readonly drill: VerseDrill;
}): ReactNode {
  const [item] = items;
  if (item?.drilled == null) return null;
  const { before, drilled } = item;
  const { direction, words } =
    request.kind === "clean"
      ? missesChange(before.misses, drilled.misses)
      : speedChange(before.speed, drilled.speed);
  return (
    <Notice sym={passed ? "tick" : "left"} name="drill-verse-result">
      <b>{passed ? "Passed." : "Not yet. Go again."}</b>{" "}
      {/* Verses typed in Read since can make the drill another verse than the one kept. */}
      {verseText(item) !== verseText(drill) && `${verseText(item)}: `}
      {request.kind === "clean"
        ? `${plural(drilled.misses, "miss", "misses")}, ${missesText(before.misses)} before`
        : `${speedText(drilled.speed)} words a minute, ${speedText(before.speed)} before`}
      . <WayMark direction={direction}>{words}</WayMark>
    </Notice>
  );
}

function Notice({
  sym,
  name,
  children,
}: {
  readonly sym: "tick" | "left" | "half";
  readonly name: string;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <div
      className={clsx("gt-notice", styles.notice)}
      role="status"
      data-gt={name}
    >
      <Sym name={sym} />
      <p>{children}</p>
    </div>
  );
}

const NoScore = () => (
  <p className={styles.small}>A drill does not change your score.</p>
);
