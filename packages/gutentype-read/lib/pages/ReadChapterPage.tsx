import {
  accountOfPage,
  type BibleView,
  ContinueLink,
  ProgressFailed,
  ScoreReadout,
  TodayLine,
  useBibleView,
  useDailyGoal,
  useScore,
  verseFromQuery,
  waitText,
} from "@gutentype/challenge";
import {
  type BookInfo,
  type BookText,
  GutentypePaths,
  type Pack,
  readBookPath,
  readChapterPath,
  translationLabel,
} from "@gutentype/content";
import {
  type History,
  keysStore,
  type Mark,
  meets,
  syncKeys,
  type TypedVerse,
  typingsIn,
} from "@gutentype/engine";
import {
  BandAside,
  PageName,
  Readout,
  Readouts,
  Sym,
  TypingScreen,
} from "@gutentype/ink";
import { LoadingProgress } from "@keybr/pages-shared";
import { useSettings } from "@keybr/settings";
import {
  Feedback,
  type LineList,
  type TextDisplaySettings,
  type TextInputSettings,
  toTextDisplaySettings,
  toTextInputSettings,
} from "@keybr/textinput";
import { type IInputEvent, ModifierState } from "@keybr/textinput-events";
import { TextArea } from "@keybr/textinput-ui";
import { type Focusable } from "@keybr/widget";
import { clsx } from "clsx";
import {
  type CSSProperties,
  memo,
  type MouseEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link, useLocation, useParams } from "react-router";
import { markText, percentText, readCopy, speedText } from "../copy.ts";
import { useKeepVisible } from "../keep-visible.ts";
import { VerseMinutes } from "../minutes.ts";
import {
  chapterProgress,
  rowsOf,
  summarize,
  type VerseRow,
} from "../progress/rows.ts";
import { readProgress, useReadProgress } from "../progress/store.ts";
import * as styles from "../Read.module.less";
import { finishVerse, shareCardFor } from "../share/card.ts";
import { ShareCardView } from "../share/ShareCardView.tsx";
import { useHistory } from "../use-history.ts";
import {
  type ChapterVerse,
  chapterVerses,
  VerseSession,
} from "../verse-session.ts";
import { ChapterResult } from "./ChapterResult.tsx";
import {
  BibleStanding,
  bookRows,
  Page,
  rowsLoading,
  typedElsewhere,
  useBookText,
  usePack,
} from "./parts.tsx";
import { MarkMet, ReadMark, useMark } from "./ReadMark.tsx";

/**
 * `/read/:book/:chapter`: the chapter is the page (ISC-14). Its verses with their numbers, one verse typed at a time
 * on Keybr's TextInput + TextArea with live error marks, no timer, a row the moment each verse is finished (ISC-15),
 * per-verse and chapter speed and accuracy (ISC-59), and on return the cursor on the next untyped verse (ISC-16).
 */
export function ReadChapterPage(): ReactNode {
  const { book: bookId = "", chapter: chapterParam = "" } = useParams();
  const named = verseFromQuery(useLocation().search);
  const pack = usePack();
  const info = pack.book(bookId);
  if (info == null) {
    return (
      <Page>
        <p className="gt-lead">
          {readCopy.noSuchBook(bookId, translationLabel(pack))}
        </p>
        <nav className="gt-crumbs" aria-label="Breadcrumb">
          <Link to={GutentypePaths.read}>
            <Sym name="left" />
            {readCopy.allBooks}
          </Link>
        </nav>
      </Page>
    );
  }
  const chapter = /^[1-9][0-9]*$/.test(chapterParam) ? Number(chapterParam) : 0;
  if (chapter < 1 || chapter > info.chapters.length) {
    return (
      <Page>
        <p className="gt-lead">
          {readCopy.noSuchChapter(info.name, chapterParam)}
        </p>
        <nav className="gt-crumbs" aria-label="Breadcrumb">
          <Link to={readBookPath(info.id)}>
            <Sym name="left" />
            {readCopy.backToBook(info.name)}
          </Link>
        </nav>
      </Page>
    );
  }
  return (
    <ChapterLoader
      key={`${pack.id}/${info.id}/${chapter}/${named}`}
      pack={pack}
      info={info}
      chapter={chapter}
      named={named}
    />
  );
}

function ChapterLoader({
  pack,
  info,
  chapter,
  named,
}: {
  readonly pack: Pack;
  readonly info: BookInfo;
  readonly chapter: number;
  readonly named: number | null;
}): ReactNode {
  const text = useBookText(pack, info.id);
  const bible = useBibleView(readProgress, pack);
  useDailyGoal(useSettings().settings);
  // Once open it stays open: Try again reads the verses anew, and must not take away what is being typed.
  const [opened, setOpened] = useState(false);
  const opens = opened || !rowsLoading();
  if (opens && !opened) setOpened(true);
  if (text.state === "failed") {
    return (
      <Page>
        <p className="gt-lead">{readCopy.loadFailed}</p>
      </Page>
    );
  }
  // The cursor waits for the verses of every translation, or for word that they cannot be read.
  if (text.state === "loading" || !opens) {
    return (
      <Page>
        <LoadingProgress />
      </Page>
    );
  }
  return (
    <Chapter
      pack={pack}
      info={info}
      book={text.book}
      chapter={chapter}
      named={named}
      bible={bible}
    />
  );
}

/** The first untyped, non-omitted verse after `from` (wrapping to the chapter's start), or null when all are typed. */
function nextVerse(
  verses: readonly ChapterVerse[],
  typed: { has(verse: number): boolean },
  from: number,
): number | null {
  const open = verses.filter((v) => !v.omitted && !typed.has(v.verse));
  return (open.find((v) => v.verse > from) ?? open[0])?.verse ?? null;
}

function typedVerses(rows: readonly VerseRow[]): Map<number, VerseRow> {
  return new Map(rows.map((row) => [row.verse, row]));
}

/**
 * The rows with the numbers the history has for them, so that a verse and its chapter never show two speeds (ISC-193).
 * A verse last typed on a touch screen is not in the history, and keeps its own.
 */
function withHistory(
  rows: readonly VerseRow[],
  typings: History["typings"],
): VerseRow[] {
  const latest = new Map(typings.map((typing) => [typing.verse, typing]));
  return rows.map((row) => {
    const typing = latest.get(row.verse);
    return typing != null && typing.finishedAt >= row.ts
      ? { ...row, speed: typing.speed, accuracy: typing.accuracy }
      : row;
  });
}

/** The verses of a chapter typed in any translation, as the whole-Bible counter takes them: the cursor's own set. */
const typedAnywhere = (bookId: string, chapter: number): Set<number> =>
  new Set(
    bookRows(bookId)
      .filter((row) => row.chapter === chapter)
      .map(({ verse }) => verse),
  );

const finePointer = () => {
  try {
    return globalThis.matchMedia?.("(pointer: fine)").matches ?? false;
  } catch {
    return false;
  }
};

export function Chapter({
  pack,
  info,
  book,
  chapter,
  named,
  bible,
}: {
  readonly pack: Pack;
  readonly info: BookInfo;
  readonly book: BookText;
  readonly chapter: number;
  /** The verse the address asks for. */
  readonly named: number | null;
  readonly bible: BibleView;
}): ReactNode {
  const { settings } = useSettings();
  const textDisplay = useMemo(
    () => toTextDisplaySettings(settings),
    [settings],
  );
  const textInput = useMemo(() => toTextInputSettings(settings), [settings]);
  const { rows } = useReadProgress(pack);
  const view = useHistory();
  const score = useScore(view);
  const [mark, chooseMark] = useMark(view);
  // The marks, the numbers and the card are the active translation's; only the cursor goes by every translation's verses.
  const chapterRows = useMemo(
    () =>
      withHistory(
        rowsOf(rows, pack, info.id, chapter),
        typingsIn(view.history, { pack: pack.id, book: info.id, chapter }),
      ),
    [rows, view.history, pack, info.id, chapter],
  );
  const typed = useMemo(() => typedVerses(chapterRows), [chapterRows]);
  const verses = useMemo(
    () => chapterVerses(book, pack, chapter),
    [book, pack, chapter],
  );

  // On arrival the cursor sits on the verse the address names, or on the first untyped one of the chapter (CONTRACTS § 2
  // cursor rule). A reload keeps the address, so a named verse typed since is stepped over.
  const start = (named ?? 1) - 1;
  const { complete = false, pending } = bible;
  // While some verses could not be read, the first one with no row may be typed: only a verse that somebody named will do.
  const [active, setActive] = useState<number | null>(() => {
    const typed = typedAnywhere(info.id, chapter);
    if (complete) return nextVerse(verses, typed, start);
    const { next } = bible;
    const told =
      named ??
      (next?.book.id === info.id && next.chapter === chapter
        ? next.verse
        : null);
    return verses.some((v) => v.verse === told && !v.omitted) &&
      !typed.has(told!)
      ? told
      : null;
  });
  // When the rest arrive the cursor goes where it belongs: on from here, or null to leave it on a verse that the person
  // has picked or begun to type.
  const goesFrom = useRef<number | null>(complete ? null : start);
  const place = useEffectEvent(() => {
    if (goesFrom.current != null) {
      const typed = typedAnywhere(info.id, chapter);
      setActive(nextVerse(verses, typed, goesFrom.current));
    }
  });
  useEffect(() => {
    if (complete) place();
  }, [complete]);
  const handleType = useCallback(() => {
    goesFrom.current = null;
  }, []);

  const handleSelect = useCallback((verse: number) => {
    goesFrom.current = null;
    setActive(verse);
  }, []);

  // The chapter's last verse was typed just now, and not before the page was opened.
  const [arrived, setArrived] = useState(false);
  const handleFinish = useCallback(
    (row: VerseRow, record: TypedVerse | null) => {
      const again = typedAnywhere(info.id, chapter).has(row.verse);
      finishVerse(readProgress, row, pack);
      const done = typedAnywhere(info.id, chapter);
      const next = nextVerse(verses, done, row.verse);
      // With the chapter done, someone who types a verse again goes on with those not typed in this translation.
      const here = typedVerses(
        rowsOf(readProgress.rows(pack.id), pack, info.id, chapter),
      );
      goesFrom.current = row.verse;
      const goesTo =
        next ?? (again ? nextVerse(verses, here, row.verse) : null);
      setActive(goesTo);
      setArrived(goesTo == null);

      if (record) {
        try {
          keysStore.record(record);
        } catch {
          // Progress and the next verse are independent of local capture.
        }
      }
      void syncKeys(accountOfPage()?.id ?? null, keysStore).catch(() => {
        // Unacknowledged finishes stay queued for the next verse.
      });
    },
    [pack, info.id, chapter, verses],
  );

  const progress = useMemo(
    () => chapterProgress(rows, pack, info.id, chapter, info),
    [rows, pack, info, chapter],
  );
  const counted = bible.count.books.find(({ book }) => book.id === info.id)!
    .chapters[chapter - 1];
  // The challenge has more of this chapter than this translation does: the count says whose it is. Until every verse is
  // read it is the server's count, or none.
  const shown = complete ? progress : counted;
  const versesTypedText = pending
    ? waitText(bible)
    : counted.typed === shown.typed
      ? readCopy.versesTyped(shown.typed, shown.total)
      : readCopy.typedInPack(shown.typed, shown.total, pack.info.short);
  const elsewhere = complete
    ? typedElsewhere(bookRows(info.id), pack, info, counted)
    : null;
  const summary = useMemo(
    () => (complete ? summarize(chapterRows) : null),
    [complete, chapterRows],
  );
  const card = useMemo(
    () =>
      active == null ? shareCardFor(rows, pack, info.id, bible.count) : null,
    [active, rows, pack, info.id, bible.count],
  );
  const before = useMemo(
    () => (active == null ? verses : verses.slice(0, active - 1)),
    [active, verses],
  );
  const after = useMemo(
    () => (active == null ? [] : verses.slice(active)),
    [active, verses],
  );
  const activeVerse = active == null ? null : (verses[active - 1] ?? null);
  const done =
    active == null &&
    nextVerse(verses, typedAnywhere(info.id, chapter), 0) == null;
  const readouts = (
    <Readouts>
      <Readout
        name={readCopy.speed}
        value={summary == null ? "–" : speedText(summary.speed)}
      />
      <Readout
        name={readCopy.accuracy}
        value={summary == null ? "–" : percentText(summary.accuracy)}
      />
    </Readouts>
  );
  const result = done && arrived;

  return (
    <Page>
      <PageName>{readCopy.chapterTitle(info.name, chapter)}</PageName>
      <BandAside>
        <p className="gt-band__stats">
          {pending ? (
            versesTypedText
          ) : (
            <>
              <b>{shown.typed}</b>
              {versesTypedText.slice(String(shown.typed).length)}
              <br />
              <BibleStanding view={bible} />
              <br />
              <ScoreReadout view={score} size="inline" />
            </>
          )}
          <br />
          No timer
        </p>
      </BandAside>

      <div
        className={clsx("gt-chapter gt-stack", activeVerse && styles.typing)}
      >
        {result ? (
          <ChapterResult
            pack={pack}
            info={info}
            chapter={chapter}
            typed={progress.typed}
            bible={bible}
            arrived={arrived}
            mark={mark}
            otherwise={readouts}
          />
        ) : (
          <div className="gt-row">
            {readouts}
            <p className={clsx("gt-hint", styles.punctHint)}>
              {readCopy.punctuationHint}
            </p>
          </div>
        )}

        {!done && <ReadMark mark={mark} onChoose={chooseMark} />}

        <ProgressFailed view={bible} />

        {active == null && !done && (
          <p className="gt-hint">{readCopy.pickVerse}</p>
        )}

        {done && !result && (
          <div className={clsx("gt-notice", styles.doneNotice)} role="status">
            <span data-gt-mark="done">
              <Sym name="tick" /> {readCopy.chapterDone(info.name, chapter)}
            </span>
            <ContinueLink view={bible} className={styles.resumeBtn} />
          </div>
        )}

        {active == null && (
          <div className="gt-screen gt-today-alone">{TODAY}</div>
        )}

        {elsewhere != null && <p className="gt-hint">{elsewhere.line}</p>}

        {card != null && <ShareCardView card={card} />}

        <div className={styles.verseFlow}>
          {before.length > 0 && (
            <ol className={styles.verses} aria-label={readCopy.versesLabel}>
              {before.map((v) => (
                <VerseItem
                  key={v.verse}
                  verse={v}
                  stat={statOf(typed.get(v.verse))}
                  met={metBy(mark, typed.get(v.verse))}
                  onSelect={handleSelect}
                />
              ))}
            </ol>
          )}

          {activeVerse != null && !activeVerse.omitted && (
            <ActiveVerse
              pack={pack}
              info={info}
              chapter={chapter}
              verse={activeVerse}
              textInput={textInput}
              textDisplay={textDisplay}
              readout={
                mark == null || !complete
                  ? versesTypedText
                  : markText.soFar(mark.lever, summary)
              }
              onType={handleType}
              onFinish={handleFinish}
            />
          )}

          {after.length > 0 && (
            <ol
              className={clsx(styles.verses, styles.versesAfter)}
              aria-label={
                before.length === 0 ? readCopy.versesLabel : undefined
              }
            >
              {after.map((v) => (
                <VerseItem
                  key={v.verse}
                  verse={v}
                  stat={statOf(typed.get(v.verse))}
                  met={metBy(mark, typed.get(v.verse))}
                  onSelect={handleSelect}
                />
              ))}
            </ol>
          )}
        </div>

        <nav className={styles.pager} aria-label="Chapters">
          {chapter > 1 ? (
            <Link className="gt-btn" to={readChapterPath(info.id, chapter - 1)}>
              <Sym name="left" />
              {readCopy.previousChapter}
            </Link>
          ) : (
            <span />
          )}
          {chapter < info.chapters.length && (
            <Link
              className="gt-btn gt-btn--main"
              to={readChapterPath(info.id, chapter + 1)}
            >
              {readCopy.nextChapter}
              <Sym name="right" />
            </Link>
          )}
        </nav>
      </div>
    </Page>
  );
}

/** One element, so that a keystroke never draws it. */
const TODAY = <TodayLine />;

/** One verse on the screen: its keys so far, and whether the last one was wrong. */
type Typing = {
  readonly session: VerseSession;
  readonly lines: LineList;
  readonly miss: boolean;
};

/**
 * The verse being typed. Its typing state lives here, so a keystroke re-renders this section and never the chapter's
 * verse list, readouts or band.
 *
 * It has no key on purpose: the same section, with the same box inside, goes from verse to verse. A phone closes its
 * keyboard the moment the box that is being typed in goes away.
 */
const ActiveVerse = memo(function ActiveVerse({
  pack,
  info,
  chapter,
  verse,
  textInput,
  textDisplay,
  readout,
  onType,
  onFinish,
}: {
  readonly pack: Pack;
  readonly info: BookInfo;
  readonly chapter: number;
  readonly verse: ChapterVerse;
  readonly textInput: TextInputSettings;
  readonly textDisplay: TextDisplaySettings;
  /** At the end of the line over the text: how far the chapter is, or how it goes against the mark. */
  readonly readout: string;
  readonly onType: () => void;
  readonly onFinish: (row: VerseRow, record: TypedVerse | null) => void;
}): ReactNode {
  const begin = (): Typing => {
    const session = new VerseSession(
      { pack: pack.id, book: info.id, chapter, verse: verse.verse },
      verse.text,
      textInput,
    );
    return { session, lines: session.lines, miss: false };
  };
  const [typing, setTyping] = useState(begin);
  let { session, lines, miss } = typing;
  if (session.ref.verse !== verse.verse) {
    // Another verse: nothing of the last one is ever drawn.
    const next = begin();
    ({ session, lines, miss } = next);
    setTyping(next);
  }
  const [minutes] = useState(() => new VerseMinutes());
  const [tapped, setTapped] = useState(false);
  const [, setCapsLock] = useState(false);
  const [focusCount, setFocusCount] = useState(0);

  const activeRef = useRef<HTMLElement>(null);
  const focusRef = useRef<Focusable>(null);
  const follow = useKeepVisible(activeRef, true);

  // The hidden textarea Keybr types into gets a name, so the verse is a labeled textbox.
  useEffect(() => {
    activeRef.current
      ?.querySelector("textarea")
      ?.setAttribute("aria-label", readCopy.verseLabel);
  }, []);

  useEffect(
    () => () => {
      minutes.begin();
    },
    [minutes, verse.verse],
  );

  useEffect(() => minutes.watch(), [minutes]);

  // The finished verse is now a row above this one. Place the new line before the browser paints either.
  useLayoutEffect(() => {
    focusRef.current?.focus();
    follow();
  }, [verse.verse, follow]);

  useLayoutEffect(() => follow("key"), [lines, follow]);

  // Keybr draws the caret in the same render that counts the focus here, so there is a caret to follow by now. A frame
  // asked for when the focus came could run before that render, and leave the line where it was until the next key.
  useLayoutEffect(() => {
    if (focusCount > 0) {
      follow();
    }
  }, [focusCount, follow]);

  const handleInput = useCallback(
    (event: IInputEvent) => {
      minutes.key(event.timeStamp);
      onType();
      const { feedback, row, record } = session.onInput(event);
      setTyping({
        session,
        lines: session.lines,
        miss: feedback === Feedback.Failed,
      });
      if (row != null) {
        onFinish(row, record);
      }
    },
    [session, minutes, onType, onFinish],
  );

  /*
   * Keybr gives its box the focus when the page opens, which on a phone brings no keyboard up, and a box that has the
   * focus does not ask for the keyboard again. So a finger takes the focus away and gives it back.
   */
  const handleClick = useCallback(() => {
    if (!finePointer()) {
      focusRef.current?.blur();
    }
    focusRef.current?.focus();
    setTapped(true);
  }, []);

  const handleFocus = useCallback(() => {
    setCapsLock(ModifierState.capsLock);
    setFocusCount((count) => count + 1);
  }, []);

  const handleBlur = useCallback(() => {
    setTyping((prev) => (prev.miss ? { ...prev, miss: false } : prev));
  }, []);

  const syncCapsLock = useCallback(() => {
    setCapsLock(ModifierState.capsLock);
  }, []);

  return (
    <section
      ref={activeRef}
      className={clsx("gt-v gt-v--now", styles.activeSection)}
      aria-label={readCopy.verseNumber(verse.verse)}
      data-gt-active-verse={verse.verse}
      style={{ "--gt-verse": `"${verse.verse}"` } as CSSProperties}
      // A press on the screen must not take the focus out of it: Keybr then draws the text anew and the click is lost.
      onMouseDown={preventBlur}
      onClick={handleClick}
    >
      <TypingScreen
        verse={true}
        miss={miss}
        meta={[
          <>
            <b>
              {info.name} {chapter}:{verse.verse}
            </b>{" "}
            · You are here
          </>,
          <>
            <span className={clsx(!tapped && "gt-only-desk")}>{readout}</span>
            {!tapped && (
              <span className="gt-only-phone">{readCopy.tapToType}</span>
            )}
          </>,
        ]}
        foot={TODAY}
      >
        <TextArea
          focusRef={focusRef}
          settings={textDisplay}
          lines={lines}
          wrap={true}
          onInput={handleInput}
          onFocus={handleFocus}
          onBlur={handleBlur}
          onKeyDown={syncCapsLock}
          onKeyUp={syncCapsLock}
        />
      </TypingScreen>
    </section>
  );
});

const metBy = (mark: Mark | null, row: VerseRow | undefined): boolean | null =>
  mark == null || row == null ? null : meets(mark, row);

const statOf = (row: VerseRow | undefined): string | null =>
  row == null ? null : readCopy.verseStats(row.speed, row.accuracy);

const preventBlur = (event: MouseEvent) => {
  event.preventDefault();
};

const VerseItem = memo(function VerseItem({
  verse,
  stat,
  met,
  onSelect,
}: {
  readonly verse: ChapterVerse;
  /** Its numbers in words, so that a finished verse draws no other verse again. Null: not typed. */
  readonly stat: string | null;
  /** Whether it met the chosen mark. Null: none is chosen. */
  readonly met: boolean | null;
  readonly onSelect: (verse: number) => void;
}): ReactNode {
  const state = verse.omitted ? "omitted" : stat != null ? "typed" : "upcoming";
  return (
    <li
      className={clsx("gt-v", state === "typed" && "gt-v--done")}
      data-gt-verse={verse.verse}
      data-gt-state={state}
    >
      <span className="gt-v__n">
        {verse.omitted ? (
          verse.verse
        ) : (
          <button
            type="button"
            className={styles.verseBtn}
            aria-label={readCopy.typeVerse(verse.verse)}
            title={readCopy.typeVerse(verse.verse)}
            onMouseDown={preventBlur}
            onClick={() => onSelect(verse.verse)}
          >
            {state === "typed" && (
              <span data-gt-mark="done">
                <Sym name="tick" />
              </span>
            )}
            <span>{verse.verse}</span>
          </button>
        )}
      </span>
      {verse.omitted ? (
        <p className={styles.omittedText}>
          <span className="gt-tag gt-tag--none" aria-hidden="true">
            —
          </span>
          <span>{readCopy.notInTranslation}</span>
        </p>
      ) : (
        <p>{verse.text}</p>
      )}
      {stat != null && (
        <span className="gt-v__stat">
          <span className={styles.srOnly}>{readCopy.typed} </span>
          {stat}
          {met != null && <MarkMet met={met} />}
        </span>
      )}
    </li>
  );
});
