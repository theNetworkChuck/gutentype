/*
 * A finished chapter's result (ISC-193). What it says is drawn here from the engine's own types, made from a made-up
 * person's typing; the page test types a chapter's last verse and looks at what comes.
 */
import { afterEach, beforeEach, test } from "node:test";
import { localDate } from "@gutentype/challenge";
import { readChapterPath } from "@gutentype/content";
import { gutentypeProps, loadBook, Pack } from "@gutentype/content";
import {
  compare,
  type Comparison,
  type CostlyWord,
  type History,
  historyOf,
  keysStore,
  phraseAround,
  type ScoreSpan,
  type Stretch,
  type TypedVerse,
  typeHistory,
  type Typing,
  type VerseFacts,
  type Way,
} from "@gutentype/engine";
import { FakeIntlProvider } from "@keybr/intl";
import { FakeSettingsContext, Settings } from "@keybr/settings";
import {
  act,
  cleanup,
  fireEvent,
  render,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import {
  deepEqual,
  equal,
  includes,
  isFalse,
  isNotNull,
  isNull,
  isTrue,
} from "rich-assert";
import { percentText, speedText } from "../copy.ts";
import { IdbReadRows } from "../progress/local.ts";
import { type VerseRow } from "../progress/rows.ts";
import { readProgress } from "../progress/store.ts";
import {
  type ChapterOutcome,
  chapterOutcome,
  OutcomeView,
} from "./ChapterResult.tsx";
import { ReadChapterPage } from "./ReadChapterPage.tsx";

const { chapters: acts } = await loadBook(Pack.BSB, "acts");
const place = { pack: "bsb", book: "acts", chapter: 13 };
const now = Date.UTC(2026, 11, 30, 18);

const versesOf = (chapter: number) =>
  acts[chapter - 1].flatMap((text, i) =>
    text === ""
      ? []
      : [{ pack: "bsb", book: "acts", chapter, verse: i + 1, text }],
  );
const facts: VerseFacts = {
  versesIn: ({ chapter }) => versesOf(chapter).length,
  textOf: ({ chapter, verse }) => acts[chapter - 1]?.[verse - 1] ?? null,
};
/** Acts 12 and then the whole of Acts 13, by a person who misses more than most. */
const records = typeHistory([...versesOf(12), ...versesOf(13)], {
  until: now,
  missRate: 0.04,
});
const history = historyOf([], records, facts);
const in13 = history.typings.filter(({ chapter }) => chapter === 13);
const mean = (typings: readonly Typing[], of: "speed" | "accuracy") =>
  typings.reduce((sum, typing) => sum + typing[of], 0) / typings.length;

const stretchOf = (typings: readonly Typing[]): Stretch => ({
  speed: mean(typings, "speed"),
  accuracy: mean(typings, "accuracy"),
  verses: typings.length,
  days: 1,
  missed: null,
  from: typings[0].finishedAt,
  to: typings.at(-1)!.finishedAt,
});
const in12 = history.typings.filter(({ chapter }) => chapter === 12);
const compared = (speed: Way, accuracy: Way): Comparison => ({
  now: stretchOf(in13),
  before: stretchOf(in12),
  speed: { by: 0, least: 0, way: speed },
  accuracy: { by: 0, least: 0, way: accuracy },
});
const words: readonly CostlyWord[] = (
  [
    [14, "Pisidian", 2, 1534],
    [19, "vanquished", 1, 940],
  ] as const
).map(([verse, word, misses, lost]) => {
  const text = acts[12][verse - 1];
  const start = [...text.slice(0, text.indexOf(word))].length;
  return {
    ...{ ...place, verse, word, misses, lost, speed: 200 },
    phrase: phraseAround(text, [start, start + word.length]),
  };
});
const outcome = (over: Partial<ChapterOutcome> = {}): ChapterOutcome => ({
  ...chapterOutcome(history, place)!,
  compared: compared("up", "down"),
  span: { from: 842, to: 851, came: stretchOf(in13), left: stretchOf(in12) },
  words,
  ...over,
});

const draw = (over: Partial<ChapterOutcome> = {}, typed = 52) => {
  cleanup();
  const r = render(
    <MemoryRouter>
      <OutcomeView outcome={outcome(over)} name="Acts 13" typed={typed} />
    </MemoryRouter>,
  );
  const part = (name: string) =>
    r.container.querySelector<HTMLElement>(`[data-gt="${name}"]`)!;
  return { ...r, part, text: r.container.textContent! };
};

afterEach(cleanup);

test("ISC-193: a chapter's numbers are its verses' own in the history, each with equal weight", () => {
  const {
    typings,
    numbers,
    missed,
    latest,
    compared: against,
  } = chapterOutcome(history, place)!;
  equal(typings.length, 52);
  deepEqual(
    typings.map(({ verse }) => verse),
    Array.from({ length: 52 }, (_, i) => i + 1),
  );
  isTrue(Math.abs(numbers.speed - mean(in13, "speed")) < 1e-6);
  isTrue(Math.abs(numbers.accuracy - mean(in13, "accuracy")) < 1e-9);
  const wrong = records
    .filter(({ chapter }) => chapter === 13)
    .flatMap(({ keys }) => keys.filter(({ wrong }) => wrong != null));
  isTrue(wrong.length > 0);
  equal(missed, wrong.length);
  isTrue(latest);
  // Its usual is Acts 12, and never the chapter itself.
  deepEqual(against, compare(in13, in12));
});

test("ISC-193: verses typed since are no part of a chapter's result, and one it does not have has none", () => {
  const later: TypedVerse[] = typeHistory(versesOf(14), {
    until: now + 3_600_000,
    seed: 9,
  });
  const more: History = historyOf([], [...records, ...later], facts);
  const { latest, ...rest } = chapterOutcome(more, place)!;
  const { latest: was, ...before } = chapterOutcome(history, place)!;
  deepEqual([was, latest], [true, false]);
  deepEqual(rest, before);
  isNull(chapterOutcome(history, { ...place, pack: "kjv" }));
});

test("ISC-193: one sentence, and both numbers with the usual and a word with a shape", () => {
  const { container, text, part } = draw();
  const { missed, numbers } = chapterOutcome(history, place)!;
  equal(
    part("result-sentence").textContent,
    `You typed it faster than usual, with more misses for its length: ${missed} missed keys in 52 verses.`,
  );
  includes(text, `Words a minute${speedText(numbers.speed)}faster than usual`);
  includes(
    text,
    `Your usual is ${speedText(mean(in12, "speed"))} words a minute.`,
  );
  includes(
    text,
    `Keys right${percentText(numbers.accuracy)}more misses than usual`,
  );
  includes(
    text,
    `Your usual is ${percentText(mean(in12, "accuracy"))} of keys right.`,
  );
  // Every direction has a shape beside its words.
  for (const [speed, accuracy, sentence] of [
    ["up", "down", "faster than usual, with more misses for its length"],
    ["down", "up", "slower than usual, with fewer misses for its length"],
    ["same", "same", "as fast as usual, with the usual misses"],
  ] as const) {
    const r = draw({ compared: compared(speed, accuracy) });
    includes(r.part("result-sentence").textContent!, sentence);
    for (const way of r.container.querySelectorAll("[data-way]")) {
      isTrue(way.textContent!.length > 0);
      const shape = way.querySelector('[aria-hidden="true"]')!;
      isNotNull(shape);
      equal(
        shape.getAttribute("data-sym"),
        way.getAttribute("data-way") === "same"
          ? null
          : way.getAttribute("data-way"),
      );
    }
  }
  isFalse(/sample/i.test(container.textContent!));
});

test("ISC-193: with nothing typed before it there is no usual, and none is made up", () => {
  const { text, container, part } = draw({
    compared: null,
    span: { from: null, to: 780, came: stretchOf(in13), left: null },
  });
  includes(text, "Nothing was typed before it");
  includes(text, "No usual yet.");
  isFalse(text.includes("Your usual is"));
  isNull(container.querySelector('[data-gt="usual-line"]'));
  isFalse(text.includes("your usual speed"));
  includes(part("score-moved").textContent!, "Your score starts at 780");
});

test("ISC-193: a bar for every verse, the usual drawn across, and the verses with the most misses numbered", () => {
  const { container, part } = draw();
  const bars = [...container.querySelectorAll<HTMLElement>("[data-verse]")];
  equal(bars.length, 52);
  const share = (e: HTMLElement) => Number(e.style.getPropertyValue("--share"));
  const top = Math.max(...in13.map(({ speed }) => speed));
  bars.forEach((bar, i) => {
    isTrue(Math.abs(share(bar) - in13[i].speed / top) < 1e-6);
  });
  const line = container.querySelector<HTMLElement>('[data-gt="usual-line"]')!;
  isTrue(Math.abs(share(line) - mean(in12, "speed") / top) < 1e-6);
  const most = in13
    .map(({ missed }) => missed!)
    .sort((a, b) => b - a)
    .slice(0, 3);
  const worst = bars.filter((bar) => bar.dataset.worst != null);
  equal(worst.length, 3);
  deepEqual(
    worst
      .map((bar) => Number(bar.querySelector("b")!.textContent))
      .sort((a, b) => b - a),
    most,
  );
  // In words too, for whom the bars say nothing.
  for (const bar of worst) {
    includes(
      part("most-misses").textContent!,
      `Acts 13:${bar.dataset.verse}, `,
    );
  }
  // A usual over every bar still fits.
  const slow = compared("down", "same");
  const over = draw({
    compared: { ...slow, before: { ...slow.before, speed: top * 2 } },
  });
  equal(
    share(over.container.querySelector<HTMLElement>('[data-gt="usual-line"]')!),
    1,
  );
});

test("ISC-193: what the score did and why, the verses that came in against the ones they pushed out", () => {
  const came = { ...stretchOf(in13), speed: 486.5, accuracy: 0.974 };
  const left = { ...stretchOf(in13), speed: 457, accuracy: 0.978 };
  const say = (span: ScoreSpan, latest = true) =>
    draw({
      ...{ span, latest },
      compared: { ...compared("up", "down"), now: came },
      replaced: span.left && {
        ...compared("up", "down"),
        ...{ now: came, before: span.left },
      },
    }).part("score-moved");
  const down = say({ from: 855, to: 854, came, left });
  equal(
    down.textContent,
    "Your score: 855 to 854down 1These 52 verses were faster than the 52 older ones they replaced (97.3 against 91.4 words a minute), " +
      "but with more misses for their length (97.4% against 97.8% of keys right). Why the score moves",
  );
  isNotNull(down.querySelector('[data-sym="down"]'));
  equal(down.querySelector("a")!.getAttribute("href"), "/learn/score");
  const up = say({ from: 842, to: 851, came, left: { ...left, verses: 39 } });
  includes(up.textContent!, "up 9");
  includes(up.textContent!, "than the 39 older ones they replaced");
  isNotNull(up.querySelector('[data-sym="up"]'));
  includes(say({ from: 842, to: 842, came, left }).textContent!, "no change");
  includes(
    say({ from: 842, to: 851, came, left }, false).textContent!,
    "Your score then: 842 to 851",
  );
  const early = say({ from: 842, to: 851, came, left: null });
  includes(early.textContent!, `the ${in12.length} before (97.3 against `);
  includes(early.textContent!, "None is pushed out until you have 100.");
});

test("ISC-193: the score's sentence names no difference that the engine calls the same", () => {
  const came = { ...stretchOf(in13), speed: 457, accuracy: 0.96 };
  const before = { ...stretchOf(in12), speed: 467.5, accuracy: 0.961 };
  const named = /faster|slower|more misses|fewer/;
  const same = { ...compared("same", "same"), now: came, before };
  const span = { from: 830, to: 817, came, left: null };
  // Under 100 verses it is the comparison that the first sentence and the two numbers have.
  const early = draw({ compared: same, replaced: null, span });
  isFalse(named.test(early.text));
  includes(
    early.part("score-moved").textContent!,
    `These 52 verses were about as fast as the ${in12.length} before (91.4 against 93.5 words a minute), ` +
      "and with about as many misses for their length (96.0% against 96.1% of keys right). " +
      "A difference this small still moves the score. None is pushed out until you have 100.",
  );
  const still = draw({
    ...{ compared: same, replaced: null },
    span: { ...span, to: 830 },
  });
  isFalse(still.text.includes("still moves the score"));
  // After that it is the verses pushed out, by the same rule of the engine.
  const later = draw({
    ...{ compared: same, replaced: same },
    span: { ...span, left: before },
  });
  isFalse(named.test(later.text));
  includes(later.text, `the ${in12.length} older ones they replaced`);
  const half = draw({
    ...{
      compared: same,
      replaced: { ...same, speed: compared("up", "same").speed },
    },
    span: { ...span, left: before },
  }).part("score-moved").textContent!;
  includes(half, "were faster than the");
  includes(half, "and with about as many misses for their length");
  isFalse(half.includes("still moves the score"));
});

test("ISC-193: the verses pushed out are compared by the engine, and are the ones the score's own sum counts", () => {
  const long = typeHistory([...versesOf(9), ...versesOf(10), ...versesOf(13)], {
    until: now,
  });
  const all = historyOf([], long, facts);
  const own = all.typings.filter(({ chapter }) => chapter === 13);
  const first = all.typings.length - own.length;
  const out = all.typings.slice(
    Math.max(0, first - 100),
    all.typings.length - 100,
  );
  const { replaced, span } = chapterOutcome(all, place)!;
  isTrue(out.length > 0);
  deepEqual(replaced, compare(own, out));
  deepEqual(replaced!.before, span!.left);
  // With fewer than 100 in all, none is.
  const { replaced: none, span: early } = chapterOutcome(history, place)!;
  deepEqual([none, early!.left], [null, null]);
});

/** Chapters of a book, and how often a key of them is missed. */
type Step = readonly [book: string, chapters: readonly number[], rate: number];

/** What is drawn when someone goes from the first to the second, and the typing it is about. */
async function going(seed: number, from: Step, to: Step) {
  const texts = new Map<string, readonly (readonly string[])[]>();
  for (const [book] of [from, to]) {
    texts.set(book, (await loadBook(Pack.BSB, book)).chapters);
  }
  const chapterOf = (book: string, chapter: number) =>
    texts.get(book)![chapter - 1];
  const typed = ([book, chapters, missRate]: Step, until: number) =>
    typeHistory(
      chapters.flatMap((chapter) =>
        chapterOf(book, chapter)
          .map((text, i) => ({
            ...{ pack: "bsb", book, chapter, verse: i + 1, text },
          }))
          .filter(({ text }) => text !== ""),
      ),
      { until, missRate, seed },
    );
  const all = historyOf(
    [],
    [...typed(from, now - 10 * 86_400_000), ...typed(to, now)],
    {
      versesIn: ({ book, chapter }) =>
        chapterOf(book, chapter).filter((text) => text !== "").length,
      textOf: ({ book, chapter, verse }) =>
        chapterOf(book, chapter)[verse - 1] ?? null,
    },
  );
  const [book, [chapter]] = to;
  const outcome = chapterOutcome(all, { pack: "bsb", book, chapter })!;
  const { typings } = outcome;
  const first = typings[0].index;
  const { part } = draw(outcome, typings.length);
  return {
    now: typings,
    usual: all.typings.slice(0, first),
    out: all.typings.slice(first - 100, first - 100 + typings.length),
    how: part("result-sentence").textContent!,
    why: part("score-moved").textContent!,
  };
}

const missesEach = (typings: readonly Typing[]) =>
  typings.reduce((sum, { missed }) => sum + missed!, 0) / typings.length;

/** Whether what a sentence says of the misses is so: of their number, unless it says that it is for the length. */
function isSo(
  sentence: string,
  now: readonly Typing[],
  before: readonly Typing[],
): boolean {
  const [, word, share] =
    /with (fewer|more) misses( for (?:their|its) length)?/.exec(sentence) ?? [];
  isTrue(word != null, sentence);
  const by =
    share != null
      ? mean(before, "accuracy") - mean(now, "accuracy")
      : missesEach(now) - missesEach(before);
  return word === "fewer" ? by < 0 : by > 0;
}

test("ISC-193: more or fewer misses is true of longer verses and of shorter ones", async () => {
  const short = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22];
  // To longer verses with a better share of the keys right, and to shorter ones with a worse share.
  const longer = await going(
    1,
    ["proverbs", short, 0.03],
    ["acts", [13], 0.022],
  );
  const shorter = await going(
    7,
    ["acts", [9, 10, 11, 12, 13], 0.022],
    ["ezra", [2], 0.035],
  );
  // The number of misses goes the other way in both, so a sentence that only counts is false.
  isTrue(missesEach(longer.now) > missesEach(longer.out));
  isTrue(missesEach(shorter.now) < missesEach(shorter.out));
  for (const { now, usual, out, how, why } of [longer, shorter]) {
    equal(now.length, out.length);
    isTrue(isSo(why, now, out), why);
    isTrue(isSo(how, now, usual), how);
  }
  includes(longer.why, "with fewer misses for their length (");
  includes(shorter.why, "with more misses for their length (");
});

test("ISC-193: the words that cost most stand in their own phrases, with misses, seconds and verse", () => {
  const { container, part } = draw();
  const items = [...part("costly-words").querySelectorAll("li")];
  deepEqual(
    items.map((item) => item.textContent),
    [
      `${words[0].phrase.text}2 misses, 1.5 seconds lostActs 13:14`,
      `${words[1].phrase.text}1 miss, 0.9 seconds lostActs 13:19`,
    ],
  );
  deepEqual(
    [...container.querySelectorAll("mark")].map((e) => e.textContent),
    ["Pisidian", "vanquished"],
  );
  isTrue(words[0].phrase.text.length > "Pisidian".length);
});

test("ISC-192: without keystroke records it says so and how to keep them, and shows nothing in their place", () => {
  const rows = in13.map(({ finishedAt, record, ...typing }) => ({
    ...typing,
    ts: finishedAt,
  }));
  const bare = chapterOutcome(historyOf(rows, [], facts), place)!;
  equal(typeof bare.missed, "number");
  const none = draw({ typings: bare.typings, words: [] });
  const part = none.part("costly-words");
  includes(part.textContent!, "This browser does not have your keystrokes");
  equal(part.querySelector("a")!.getAttribute("href"), "/learn#keys");
  isNull(part.querySelector("li"));
  const some = draw({
    typings: [...bare.typings.slice(0, 50), ...in13.slice(50)],
  });
  includes(some.text, "From the 2 of 52 verses with keystrokes");
  includes(draw({ words: [] }).text, "No word here lost you much time.");
  // The misses of a verse whose text is not known are not guessed.
  const blind = draw({
    typings: bare.typings.map((typing) => ({ ...typing, missed: null })),
    missed: null,
  });
  isFalse(/missed key/.test(blind.text));
  includes(blind.text, "The misses of each verse are not known.");
});

test("ISC-193: verses that the history leaves out are named as left out", () => {
  includes(
    draw({ typings: in13.slice(0, 40) }).text,
    "These numbers are from 40 of its 52 verses. Typing on a touch screen, or faster than hands can, is left out.",
  );
  isFalse(draw().text.includes("left out"));
});

/* The page. 3 John is one chapter and 2 Timothy has more. */

let saved: typeof fetch;
beforeEach(async () => {
  saved = globalThis.fetch;
  globalThis.fetch = async () => new Response(null, { status: 204 });
  await new IdbReadRows().clear();
  for (const { id } of Pack.ALL) await readProgress.load(id);
});
afterEach(async () => {
  cleanup();
  await readProgress.settled();
  await keysStore.settled();
  globalThis.fetch = saved;
});
test.after(async () => {
  await new IdbReadRows().clear();
});

const app = (book: string, chapter: number, settings = new Settings()) =>
  render(
    <FakeIntlProvider>
      <FakeSettingsContext initialSettings={settings}>
        <MemoryRouter initialEntries={[readChapterPath(book, chapter)]}>
          <Routes>
            <Route path="/read/:book/:chapter" element={<ReadChapterPage />} />
          </Routes>
        </MemoryRouter>
      </FakeSettingsContext>
    </FakeIntlProvider>,
  );

let clock = 1000;
function type(box: Element, text: string): void {
  for (const char of text) {
    clock += 120;
    const event = new InputEvent("input", {
      inputType: "insertText",
      data: char,
    });
    Object.defineProperty(event, "timeStamp", { value: clock });
    act(() => {
      fireEvent(box, event);
    });
  }
}

/** Every verse but the last has a row; the last one is typed on the page. */
async function finish(book: string, chapter: number) {
  const verses = (await loadBook(Pack.BSB, book)).chapters[chapter - 1];
  for (let verse = 1; verse < verses.length; verse++) {
    const row: VerseRow = {
      ...{ pack: "bsb", book, chapter, verse },
      ...{ speed: 400 + verse, accuracy: 0.95, ts: now + verse },
    };
    readProgress.record(row);
  }
  const r = app(book, chapter);
  const box = await r.findByRole("textbox", { name: "Verse" });
  const result = () =>
    r.container.querySelector<HTMLElement>('[data-gt="chapter-result"]');
  isNull(result());
  type(box, verses.at(-1)!.slice(0, -1));
  isNull(result());
  type(box, verses.at(-1)!.at(-1)!);
  await waitFor(() => includes(result()!.textContent!, "missed keys"));
  return { ...r, verses, result: result()! };
}

test("ISC-193: the last verse of a chapter brings its result, above the verses and with one speed", async (t) => {
  const shown: Element[] = [];
  const proto = Element.prototype as { scrollIntoView?: unknown };
  const was = proto.scrollIntoView;
  proto.scrollIntoView = function (this: Element) {
    shown.push(this);
  };
  t.after(() => {
    proto.scrollIntoView = was;
  });
  const { container, result, verses, getByRole } = await finish("2-timothy", 3);
  isNotNull(getByRole("heading", { name: "2 Timothy 3 is done." }));
  // It comes first, and the page goes up to it from the last verse.
  const chapter = container.querySelector(".gt-chapter")!;
  isTrue(chapter.firstElementChild === result);
  isTrue(document.activeElement === result);
  isTrue(shown.includes(result));
  // The chapter's speed is there once, as the mean of what the verses under it say.
  equal(container.querySelectorAll(".gt-readout").length, 0);
  const speeds = [
    ...container.querySelectorAll("[data-gt-verse] .gt-v__stat"),
  ].map((e) => Number(/([\d.]+) a minute/.exec(e.textContent!)![1]));
  equal(speeds.length, verses.length);
  const mean = speeds.reduce((sum, speed) => sum + speed, 0) / speeds.length;
  const said = Number(/Words a minute([\d.]+)/.exec(result.textContent!)![1]);
  isTrue(Math.abs(said - mean) <= 0.1);
  const go = result.querySelector('a[data-gt="continue"]')!;
  equal(go.textContent, "Go on to 2 Timothy 4");
  equal(go.getAttribute("href"), "/read/2-timothy/4?verse=1");
  isNull(container.querySelector('[data-gt="share-card"]'));
});

test("ISC-193: the last chapter of a book shows its result and then the book's card", async () => {
  const { container, result } = await finish("3-john", 1);
  const card = container.querySelector('[data-gt="share-card"]')!;
  isTrue(
    (result.compareDocumentPosition(card) &
      Node.DOCUMENT_POSITION_FOLLOWING) !==
      0,
  );
  includes(
    result.querySelector('a[data-gt="continue"]')!.textContent!,
    "Continue at",
  );
});

test("ISC-219: in Bible in a Year a finished chapter goes on with the day, and only for someone who joined", async () => {
  for (const [chapter, count] of [
    [1, 31],
    [2, 25],
  ]) {
    for (let verse = 1; verse <= count; verse++) {
      readProgress.record({
        ...{ pack: "bsb", book: "genesis", chapter, verse },
        ...{
          speed: 400,
          accuracy: 0.95,
          ts: Date.now() + chapter * 100 + verse,
        },
      });
    }
  }
  const go = async (settings?: Settings) => {
    const { container } = app("genesis", 2, settings);
    const link = await waitFor(() => {
      const found = container.querySelector('a[data-gt="continue"]');
      isNotNull(found);
      return found!;
    });
    const said = [link.textContent, link.getAttribute("href")];
    const buttons = container.querySelectorAll('[data-gt="year-line"] .gt-btn');
    cleanup();
    return [...said, buttons.length];
  };
  deepEqual(await go(), ["Go on to Genesis 3", "/read/genesis/3?verse=1", 0]);
  deepEqual(await go(new Settings().set(gutentypeProps.year, localDate())), [
    "Go on to Matthew 1",
    "/read/matthew/1?verse=1",
    0,
  ]);
});

test("ISC-194: a finished chapter opened again shows the same result, and takes no focus", async () => {
  const first = await finish("2-john", 1);
  const { innerHTML } = first.result;
  includes(innerHTML, "costly-words");
  await keysStore.settled();
  cleanup();
  const { container } = app("2-john", 1);
  const again = () =>
    container.querySelector<HTMLElement>('[data-gt="chapter-result"]')!;
  await waitFor(() => equal(again().innerHTML, innerHTML));
  isTrue(container.querySelector(".gt-chapter")!.firstElementChild === again());
  isFalse(document.activeElement === again());
});

test("ISC-194: a chapter finished in another translation is done, with no numbers made up for this one", async () => {
  const { chapters } = await loadBook(Pack.KJV, "titus");
  chapters[0].forEach((_, i) => {
    readProgress.record({
      ...{ pack: "kjv", book: "titus", chapter: 1, verse: i + 1 },
      ...{ speed: 400, accuracy: 0.95, ts: now + i },
    });
  });
  const { container, findByText } = app("titus", 1);
  await findByText("Titus 1 is done.");
  await waitFor(() => isNotNull(container.querySelector(".gt-readout")));
  isNull(container.querySelector('[data-gt="verse-bars"]'));
  isFalse(container.textContent!.includes("Your usual"));
});
