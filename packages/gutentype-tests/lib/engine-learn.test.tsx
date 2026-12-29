/*
 * Learn past the letters, as a person sees and uses it: which screen it opens on (ISC-156, ISC-157), the reason beside
 * every lesson (ISC-154), what a lesson leaves alone (ISC-155, ISC-158), the closed and the returned spots (ISC-159),
 * the one answer (ISC-160), and the Learn results every lesson still writes (ISC-175).
 */
import "./swapped.ts";
import { after, afterEach, type Mock, mock, test } from "node:test";
import {
  lessonBucketName,
  loadBook,
  loadVerseIndex,
  Pack,
} from "@gutentype/content";
import {
  countOccurrences,
  createKeysStore,
  type KeysSnapshot,
  keysStore,
  makeTypist,
  score,
  type Spot,
  spotId,
  spotName,
  spots,
  type TypedVerse,
  verdict,
  type VerseIndex,
  type WeakSpot,
} from "@gutentype/engine";
import { lettersUnlocked } from "@gutentype/lesson";
import { englishModel } from "@gutentype/tools/lib/learn-model.ts";
import {
  fixedTypist,
  scriptureLesson,
  simulate,
} from "@gutentype/tools/lib/learn-sim.ts";
import { FakeIntlProvider } from "@keybr/intl";
import { KeyboardProvider } from "@keybr/keyboard";
import { lessonProps, LessonType } from "@keybr/lesson";
import { type PageData, PageDataContext } from "@keybr/pages-shared";
import { PhoneticModelLoader } from "@keybr/phonetic-model-loader";
import {
  makeKeyStatsMap,
  type Result,
  ResultContext,
  useResults,
} from "@keybr/result";
import { FakeSettingsContext, Settings } from "@keybr/settings";
import { IDBFactory } from "fake-indexeddb";
import { type ReactNode, useMemo, useState } from "react";
import {
  deepEqual,
  equal,
  isFalse,
  isNotNull,
  isNull,
  isTrue,
} from "rich-assert";
import { typeSlower } from "./engine-handoff-helpers.ts";
import { read } from "./read-lane.ts";

const { act, cleanup, fireEvent, render, waitFor } =
  await import("@testing-library/react");
const { MemoryRouter, Route, Routes } = await import("react-router");
const { countBible } = await import("@gutentype/challenge");
const { LearnView } = await import("@gutentype/pages");
const { AnswerPage } =
  await import("@gutentype/pages/lib/learn/AnswerPage.tsx");
const { LearnScreen } =
  await import("@gutentype/pages/lib/learn/LearnScreen.tsx");
const { LessonPage } =
  await import("@gutentype/pages/lib/learn/LessonPage.tsx");
const { LessonTenCounter } =
  await import("@gutentype/pages/lib/learn/LessonTenCounter.tsx");
const { LessonSpeedCounter } =
  await import("@gutentype/profile/lib/LessonSpeedCounter.tsx");
const { Spots } = await import("@gutentype/pages/lib/learn/Spots.tsx");

PhoneticModelLoader.loader = async () => englishModel();
const layout = document.createElement("div");
layout.id = "root";
document.body.append(layout);

afterEach(() => {
  cleanup();
  mock.restoreAll();
});
after(() => layout.remove());

const john = (await loadBook(Pack.BSB, "john")).chapters
  .slice(0, 5)
  .flatMap((verses, c) =>
    verses.map((text, v) => ({
      book: "john",
      chapter: c + 1,
      verse: v + 1,
      text,
    })),
  )
  .filter(({ text }) => text !== "");

const typedInRead = (wpm: number, count = john.length): TypedVerse[] => {
  const typist = makeTypist({ seed: 3, wpm });
  return Array.from({ length: count }, (_, i) => {
    const { text, ...ref } = john[i % john.length];
    return typist.verse(
      { pack: "bsb", ...ref },
      text,
      Date.now() - (count - i) * 60_000,
    );
  });
};

/** The browser's record of Read, whatever is behind the store. */
function withRecords(records: readonly TypedVerse[]): void {
  const snapshot: KeysSnapshot = {
    owner: null,
    records,
    pending: false,
    temporary: false,
  };
  mock.method(keysStore, "load", async () => {});
  mock.method(keysStore, "setOwner", async () => {});
  mock.method(keysStore, "getSnapshot", () => snapshot);
}

const signedOut: PageData = {
  base: "/",
  locale: "en",
  user: null,
  publicUser: { id: null, name: "Anonymous", imageUrl: null },
  settings: null,
};

function Results({
  kept,
  children,
}: {
  readonly kept: Result[];
  readonly children: ReactNode;
}) {
  const [results, setResults] = useState<readonly Result[]>([]);
  const value = useMemo(
    () => ({
      results,
      appendResults: (more: readonly Result[]) => {
        kept.push(...more);
        setResults([...results, ...more]);
      },
      clearResults: () => {},
    }),
    [results, kept],
  );
  return (
    <ResultContext.Provider value={value}>{children}</ResultContext.Provider>
  );
}

function App({
  path = "/learn",
  settings = new Settings(),
  kept = [],
  children,
}: {
  readonly path?: string;
  readonly settings?: Settings;
  readonly kept?: Result[];
  readonly children: ReactNode;
}) {
  return (
    <PageDataContext.Provider value={signedOut}>
      <FakeIntlProvider>
        <FakeSettingsContext initialSettings={settings}>
          <MemoryRouter initialEntries={[path]}>
            <Results kept={kept}>{children}</Results>
          </MemoryRouter>
        </FakeSettingsContext>
      </FakeIntlProvider>
    </PageDataContext.Provider>
  );
}

const learn = <LearnView practice={<LearnScreen />} />;
const part = (name: string) => document.querySelector(`[data-gt="${name}"]`);
const textOf = (name: string) =>
  part(name)!.textContent!.replace(/\s+/g, " ").trim();

const weak = (spot: Spot, more: Partial<WeakSpot> = {}): WeakSpot => ({
  spot,
  name: spotName(spot),
  then: { speed: 150, missRate: 0.15, samples: 30 },
  now: { speed: 180, missRate: 0.1, samples: 50 },
  average: { speed: 250, missRate: 0.04, samples: 500 },
  closed: false,
  closedAt: null,
  ...more,
});

const indexFor = (spot: Spot, from = 0): VerseIndex => ({
  pack: "bsb",
  verses: john.slice(from, from + 4),
  bySpot: { [spotId(spot)]: [0, 1, 2, 3].map((i) => [i, i + 1] as const) },
});

const base = await scriptureLesson(Pack.BSB);

/** `John 1:1` and its text, for every verse. */
const bibleByName = new Map<string, string>(
  (
    await Promise.all(
      Pack.BSB.info.books.map(({ id }) => loadBook(Pack.BSB, id)),
    )
  ).flatMap(({ name, chapters }) =>
    chapters.flatMap((verses, c) =>
      verses.map((text, v) => [`${name} ${c + 1}:${v + 1}`, text] as const),
    ),
  ),
);
const bible = [...bibleByName.values()];

const lessonFor = (spot: WeakSpot, index: VerseIndex) => (
  <KeyboardProvider>
    <LessonPage
      base={base}
      spot={spot}
      verses={{ state: "ready", index, bible }}
    />
  </KeyboardProvider>
);

let clock = 0;
/** Types the verse on the screen; the pack's curly marks are taken from the keyboard's straight ones. */
function type(
  text: string,
  box: Element = document.querySelector("textarea")!,
): void {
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

/** The verse on the screen: the engine draws them in any order. */
function onScreen(): string {
  const [, name] = /^(.+ \d+:\d+)\s*Verse \d of 4/.exec(
    part("engine-lesson")!.querySelector(".gt-type")!.textContent!,
  )!;
  return bibleByName.get(name)!;
}

test("ISC-156: a new person opens Keybr's lesson, with the line, the button and the score as before", async () => {
  withRecords([]);
  const r = render(<App>{learn}</App>);
  isNotNull(await r.findByText("Lesson score"));
  isNotNull(r.queryByRole("button", { name: "Start typing" }));
  isNotNull(part("phone-note"));
  isNotNull(part("score"));
  isNull(part("learn-answer"));
  isNull(part("lesson-reason"));
});

test("ISC-156: slower verses typed after the hand-off leave the person on the engine's page", async () => {
  withRecords([]);
  const settings = new Settings().set(lessonProps.guided.recoverKeys, true);
  const strict = await scriptureLesson(Pack.BSB, settings);
  const { results } = simulate(strict, fixedTypist);
  const slower = typeSlower(strict, john.slice(0, 20), results);
  const locked = makeKeyStatsMap(strict.letters, [...results, ...slower]);
  isFalse(lettersUnlocked(strict.update(locked)));

  let append: (results: readonly Result[]) => void;
  const Person = () => {
    append = useResults().appendResults;
    return learn;
  };
  const r = render(
    <App settings={settings}>
      <Person />
    </App>,
  );
  isNotNull(await r.findByText("Lesson score"));
  // One result short of the last letter the person is on Keybr's lesson still.
  act(() => append(results.slice(0, -1)));
  isNull(part("learn-answer"));
  isNotNull(r.queryByText("Lesson score"));
  act(() => append(results.slice(-1)));
  isNotNull(part("learn-answer"));
  for (const result of slower) {
    act(() => append([result]));
    isNotNull(part("learn-answer"));
    isNull(r.queryByText("Lesson score"));
  }
});

test("ISC-157: a Read record at the target speed on every letter opens the answer page", async () => {
  withRecords(typedInRead(60));
  const r = render(<App>{learn}</App>);
  await waitFor(() => isNotNull(part("learn-answer")));
  equal(r.getAllByRole("heading", { name: "Learn", level: 1 }).length, 1);
  isNull(document.querySelector("textarea"));
  isNull(r.queryByRole("button", { name: "Start typing" }));
  isNull(part("phone-note"));
});

test("a person's own text stays Keybr's screen, past the letters too", async () => {
  withRecords(typedInRead(60));
  const settings = new Settings()
    .set(lessonProps.type, LessonType.CUSTOM)
    .set(lessonProps.customText.content, "a text of my own");
  const r = render(<App settings={settings}>{learn}</App>);
  isNotNull(await r.findByText("Lesson score"));
  isNull(part("learn-answer"));
});

test("an address that names no open weak spot shows the answer page", async () => {
  withRecords(typedInRead(60));
  render(<App path="/learn?lesson=word:nothing">{learn}</App>);
  await waitFor(() => isNotNull(part("learn-answer")));
});

test("ISC-154: every lesson of the engine names its spot, its speed beside the average, its misses, and how much more often than usual its verses have it", async () => {
  const index = await loadVerseIndex(Pack.BSB);
  const all: Spot[] = [
    ..."etaoinqz"
      .split("")
      .map((value) => ({ level: "letter", value }) as Spot),
    ...["through", "believe", "his", "which"].map(
      (value) => ({ level: "word", value }) as Spot,
    ),
    { level: "pattern", value: "word-start" },
    { level: "pattern", value: "after-comma" },
    { level: "pattern", value: "after-period" },
    { level: "pattern", value: "quote-marks" },
    { level: "pattern", value: "last-third" },
    { level: "symbol", value: "capitals" },
    { level: "symbol", value: "punctuation" },
    { level: "symbol", value: "," },
  ];
  equal(all.length, 20);
  for (const [i, spot] of all.entries()) {
    const it = weak(spot, {
      now: { speed: 150 + i * 5, missRate: 0.1 + i / 100, samples: 50 },
    });
    const { unmount } = render(<App>{lessonFor(it, index)}</App>);
    const reason = textOf("lesson-reason");
    const name = it.name.slice(1);
    isTrue(reason.includes(name), reason);
    isTrue(reason.includes(`words a minuteHere${30 + i}Average50`), reason);
    isTrue(reason.includes(`missed keysHere${10 + i}%Average4%`), reason);
    const [, count, times] =
      /These 4 verses have it (\d+) times, about ([\d,.]+) times as often as the rest of the Bible\.$/.exec(
        reason,
      ) ?? [];
    isTrue(Number(count) >= 4, reason);
    isTrue(Number(times.replace(",", "")) >= 1.2, reason); // The index takes no verse under that.
    isNotNull(document.querySelector("textarea"));
    unmount();
  }
});

test("ISC-154: the comparison is these verses' own against the rest of the translation", () => {
  // John 1:1-4 has "him" three times; elsewhere it comes twice in 1,000 keys.
  const spot: Spot = { level: "word", value: "him" };
  const index = indexFor(spot);
  const own = index.verses.map(({ text }) => text);
  const keys = own.join("").length;
  equal(own.join(" ").match(/\bhim\b/gi)?.length, 3);
  const elsewhere = ["him", " ".repeat(994), "him"];
  const reasonWith = (bible: readonly string[]) => {
    const { unmount } = render(
      <App>
        <KeyboardProvider>
          <LessonPage
            base={base}
            spot={weak(spot)}
            verses={{ state: "ready", index, bible }}
          />
        </KeyboardProvider>
      </App>,
    );
    const reason = textOf("lesson-reason");
    unmount();
    return reason;
  };
  const times = Math.round(3 / keys / (2 / 1000));
  isTrue(
    reasonWith([...own, ...elsewhere]).endsWith(
      `have it 3 times, about ${times} times as often as the rest of the Bible.`,
    ),
    `${times} times`,
  );
  // Nothing to compare with is no comparison, and never a number of any kind.
  isTrue(reasonWith(own).endsWith("These 4 verses have it 3 times."));
});

test("an engine lesson has its verse over the text and no number, for the results kept cannot tell which lesson it is", () => {
  const spot: Spot = { level: "word", value: "him" };
  const index = indexFor(spot);
  /** Opens the lesson, types these of its verses and leaves it. */
  const visit = (kept: Result[], verses: readonly number[]) => {
    const r = render(<App kept={kept}>{lessonFor(weak(spot), index)}</App>);
    for (const i of verses) {
      for (let n = 0; onScreen() !== index.verses[i].text && n < 4; n++) {
        act(() => {
          fireEvent.keyDown(window, {
            key: "ArrowRight",
            code: "ArrowRight",
            ctrlKey: true,
          });
        });
      }
      const over = document.querySelector(".gt-type__meta")!.textContent!;
      isTrue(over.startsWith(`John 1:${index.verses[i].verse}`), over);
      isFalse(/lesson/i.test(over), over);
      // Under the text are the verses, and nothing to press.
      equal(part("engine-lesson")!.querySelectorAll("a, button").length, 0);
      type(index.verses[i].text);
    }
    const finished = part("lesson-finished") != null;
    r.unmount();
    return finished;
  };
  const once: Result[] = [];
  isTrue(visit(once, [0, 1, 2, 3]));
  const halves: Result[] = [];
  isFalse(visit(halves, [0, 1]));
  isFalse(visit(halves, [2, 3]));
  // One lesson finished, or none: all that is kept of them, but for the times, is the same. So is their kind of text
  // the same as of a lesson of the letters.
  const facts = (results: readonly Result[]) =>
    results.map(({ layout, textType, length, errors, histogram }) => ({
      layout: layout.id,
      textType: textType.id,
      length,
      errors,
      keys: [...histogram].map(({ codePoint, hitCount }) => [
        codePoint,
        hitCount,
      ]),
    }));
  equal(once.length, 4);
  deepEqual(facts(halves), facts(once));
  const [letters] = simulate(base, fixedTypist, { maxLessons: 1 }).results;
  equal(once[0].textType, letters.textType);
});

test("ISC-155, ISC-175: a lesson typed to its end is four Learn results, and nothing of Read's", () => {
  const records = typedInRead(60);
  withRecords(records);
  const record = mock.method(keysStore, "record", () => {});
  const row = mock.method(read.readProgress, "record", () => {});
  const kept: Result[] = [];
  const spot: Spot = { level: "word", value: "him" };
  const index = indexFor(spot);
  const r = render(<App kept={kept}>{lessonFor(weak(spot), index)}</App>);
  isTrue(textOf("engine-lesson").includes("Verse 1 of 4"));
  for (let i = 0; i < 4; i++) {
    equal(kept.length, i);
    isNotNull(part("lesson-reason"));
    type(onScreen());
  }
  equal(kept.length, 4);
  deepEqual(
    kept.map(({ length }) => length).sort(),
    index.verses.map(({ text }) => [...text].length).sort(),
  );
  isTrue(kept.every((result) => result.validate()));
  isNotNull(part("lesson-finished"));
  equal(record.mock.callCount(), 0);
  equal(row.mock.callCount(), 0);

  act(() => {
    fireEvent.click(r.getByRole("button", { name: "Type it again" }));
  });
  isNull(part("lesson-finished"));
  isNull(part("lesson-typed"));
  isTrue(textOf("engine-lesson").includes("Verse 1 of 4"));
  isNotNull(part("lesson-reason"));
});

test("ISC-154: every place of the weak spot is boxed in the verses around the typing, and their words stay the same", () => {
  const places: readonly (readonly [Spot, RegExp])[] = [
    [{ level: "word", value: "him" }, /\bhim\b/gi],
    [{ level: "letter", value: "b" }, /b/gi],
    [{ level: "symbol", value: "capitals" }, /[A-Z]/g],
  ];
  for (const [spot, pattern] of places) {
    const { unmount } = render(
      <App>{lessonFor(weak(spot), indexFor(spot))}</App>,
    );
    const boxed = (list: string) => {
      const items = [...part(list)!.querySelectorAll("li")];
      let boxes = 0;
      for (const item of items) {
        const text = item.querySelector("p")!.textContent!;
        isTrue(
          john.some((verse) => verse.text === text),
          text,
        );
        const marks = [...item.querySelectorAll("mark")];
        deepEqual(
          marks.map((mark) => mark.textContent),
          text.match(pattern) ?? [],
        );
        boxes += marks.length;
      }
      return [items.length, boxes] as const;
    };
    const [toType, boxes] = boxed("lesson-to-type");
    equal(toType, 3);
    isTrue(boxes > 0);
    isNull(document.querySelector(".gt-type mark"));
    type(onScreen());
    equal(boxed("lesson-to-type")[0], 2);
    equal(boxed("lesson-typed")[0], 1);
    unmount();
  }
});

for (const pack of Pack.ALL) {
  test(`ISC-154: ${pack.id}, the places boxed are the ones the verse index counts, on every verse and spot of it`, async () => {
    const { verses, bySpot } = await loadVerseIndex(pack);
    let seen = 0;
    for (const [id, postings] of Object.entries(bySpot)) {
      const colon = id.indexOf(":");
      const spot = {
        level: id.slice(0, colon),
        value: id.slice(colon + 1),
      } as Spot;
      equal(spotId(spot), id);
      for (const [i, hits] of postings) {
        equal(countOccurrences(verses[i].text, spot), hits, id);
        seen++;
      }
    }
    isTrue(seen > 10_000);
  });
}

test("ISC-76: an engine lesson sends one anonymous count, when it ends, and never the tenth-lesson one", () => {
  withRecords([]);
  localStorage.clear();
  const sent: { url: string; init: RequestInit | undefined }[] = [];
  mock.method(globalThis, "fetch", async (url: string, init?: RequestInit) => {
    sent.push({ url, init });
    return new Response(null, { status: 204 });
  });
  const kept: Result[] = [];
  const spot: Spot = { level: "word", value: "him" };
  const r = render(
    <App kept={kept}>
      <LessonTenCounter />
      <LessonSpeedCounter />
      {lessonFor(weak(spot), indexFor(spot))}
    </App>,
  );
  for (let n = 1; n <= 4; n++) {
    for (let i = 0; i < 4; i++) {
      equal(sent.length, n - 1, `lesson ${n}, verse ${i + 1}`);
      type(onScreen());
    }
    isNotNull(part("lesson-finished"));
    equal(kept.length, n * 4);
    equal(sent.length, n);
    const verses = kept.slice(-4);
    const sum = (of: (result: Result) => number) =>
      verses.reduce((total, result) => total + of(result), 0);
    const length = sum((result) => result.length);
    const speed = length / (sum((result) => result.time) / 60_000);
    const accuracy = (length - sum((result) => result.errors)) / length;
    const { url, init } = sent.at(-1)!;
    equal(url, `/_/count/${lessonBucketName(speed, accuracy)}`);
    equal(init?.credentials, "omit");
    equal(init?.body, undefined);
    act(() => {
      fireEvent.click(r.getByRole("button", { name: "Type it again" }));
    });
  }
  // A lesson left before its end sends nothing.
  for (let i = 0; i < 3; i++) type(onScreen());
  r.unmount();
  equal(kept.length, 19);
  equal(sent.length, 4);
});

test("another verse can be typed first, and the one passed over comes back", () => {
  const spot: Spot = { level: "letter", value: "h" };
  const index = indexFor(spot);
  const kept: Result[] = [];
  const r = render(<App kept={kept}>{lessonFor(weak(spot), index)}</App>);
  const first = onScreen();
  act(() => {
    fireEvent.keyDown(window, { key: "ArrowRight", ctrlKey: true });
  });
  isTrue(textOf("engine-lesson").includes("Verse 2 of 4"));
  for (let i = 0; i < 3; i++) type(onScreen());
  isTrue(textOf("engine-lesson").includes("Verse 1 of 4"));
  equal(part("lesson-typed")!.querySelectorAll("li").length, 3);
  isNull(part("lesson-finished"));
  equal(onScreen(), first);
  type(first);
  isNotNull(part("lesson-finished"));
  equal(kept.length, 4);
});

test("a lesson that could not be loaded, or has too few verses, says so and sends the person on", () => {
  const spot = weak({ level: "letter", value: "t" });
  const failed = render(
    <App>
      <KeyboardProvider>
        <LessonPage
          base={base}
          spot={spot}
          verses={{ state: "failed", index: null }}
        />
      </KeyboardProvider>
    </App>,
  );
  isTrue(textOf("no-lesson").includes("could not be loaded"));
  isNull(document.querySelector("textarea"));
  isNotNull(failed.queryByRole("link", { name: "Back to Learn" }));
  failed.unmount();
  render(<App>{lessonFor(spot, { pack: "bsb", verses: [], bySpot: {} })}</App>);
  isTrue(textOf("no-lesson").includes("not enough verses"));
});

test("ISC-155, ISC-158: ten lessons change no count, no score, no spot and no answer, and one verse in Read does", async () => {
  // The site's own store, on a database of this test's own. Only its calls are counted: nothing it says is made up.
  const db = new IDBFactory();
  const store = createKeysStore(db);
  for (const key of Object.keys(store) as (keyof typeof store)[]) {
    mock.method(keysStore, key, store[key]);
  }
  const calls = (key: "record" | "merge") =>
    (keysStore[key] as Mock<() => void>).mock.callCount();
  mock.method(
    globalThis,
    "fetch",
    async () => new Response(null, { status: 204 }),
  );
  const typist = makeTypist({
    seed: 158,
    wpm: 50,
    missRate: 0.03,
    weaknesses: [
      { spot: { level: "letter", value: "b" }, slowdown: 1.4, missRate: 0.25 },
      { spot: { level: "word", value: "him" }, slowdown: 2.2, missRate: 0.2 },
    ],
  });
  await keysStore.load();
  const typed = 440;
  for (let i = 0; i < typed; i++) {
    const { text, ...ref } = john[i % john.length];
    const at = Date.now() - (typed - i) * 60_000;
    keysStore.record(typist.verse({ pack: "bsb", ...ref }, text, at));
  }
  await keysStore.settled();
  equal(calls("record"), typed);

  const today = Date.now();
  const state = async () => {
    await keysStore.settled();
    await read.readProgress.settled();
    const { records } = keysStore.getSnapshot();
    const again = createKeysStore(db); // What a reload of the page would find.
    await again.load();
    const rows = [...Pack.ALL].flatMap((pack) => [
      ...read.readProgress.rows(pack.id),
    ]);
    return structuredClone({
      count: countBible(rows, Pack.BSB).typed,
      rows,
      records,
      saved: again.getSnapshot().records,
      score: score(records),
      verdict: verdict(records, today),
      spots: spots(records),
    });
  };
  const before = await state();
  equal(before.saved.length, typed);
  isTrue(before.score.score != null);
  isTrue(before.spots.some(({ closed }) => !closed));

  const kept: Result[] = [];
  const r = render(<App kept={kept}>{learn}</App>);
  const lessons = () => [
    ...document.querySelectorAll<HTMLElement>('[data-gt="weak-spots"] a'),
  ];
  await waitFor(() => isTrue(lessons().length > 0));
  const page = () => textOf("learn-glance") + textOf("weak-spots");
  await waitFor(() => isTrue(page().includes(String(before.score.score))));
  const shown = page();
  for (let n = 0; n < 10; n++) {
    act(() => {
      fireEvent.click(lessons()[n % lessons().length]);
    });
    await waitFor(() => isNotNull(part("lesson-reason")));
    for (let i = 0; i < 4; i++) type(onScreen());
    isNotNull(part("lesson-finished"), `lesson ${n + 1}`);
    act(() => {
      fireEvent.click(r.getByRole("link", { name: "Back to Learn" }));
    });
    await waitFor(() => equal(page(), shown)); // The score comes a moment after the page.
  }
  equal(kept.length, 40);
  equal(calls("record"), typed);
  equal(calls("merge"), 0);
  deepEqual(await state(), before);
  r.unmount();

  // The same measure is moved by one verse typed in Read, so it would have shown a lesson that was let in.
  const { text } = john.find((v) => v.chapter === 1 && v.verse === 5)!;
  const reading = render(
    <App path="/read/john/1?verse=5">
      <Routes>
        <Route path="/read/:book/:chapter" element={<read.ReadChapterPage />} />
      </Routes>
    </App>,
  );
  const box = await reading.findByRole("textbox", { name: "Verse" });
  for (const char of text) {
    fireEvent.keyDown(box, { key: char, code: "KeyA" });
    type(char, box);
    fireEvent.keyUp(box, { key: char, code: "KeyA" });
  }
  const after = await state();
  equal(calls("record"), typed + 1);
  equal(after.records.length, typed + 1);
  equal(after.saved.length, typed + 1);
  equal(after.count, before.count + 1);
  isTrue(after.score.score !== before.score.score);
});

test("ISC-159: an open spot shows then and now, a closed one its day, and a returned one says so", () => {
  const returned = weak(
    { level: "word", value: "through" },
    { closedAt: new Date(2026, 4, 2).getTime() },
  );
  const closed = (value: string, day: number) =>
    weak(
      { level: "letter", value },
      { closed: true, closedAt: new Date(2026, 5, day, 12).getTime() },
    );
  const r = render(
    <App>
      <Spots
        list={[
          returned,
          weak({ level: "letter", value: "b" }),
          closed("k", 3),
          closed("m", 9),
        ]}
        index={null}
      />
    </App>,
  );
  const rows = [...part("weak-spots")!.querySelectorAll("tbody tr")].map((tr) =>
    tr.textContent!.replace(/\s+/g, " "),
  );
  isTrue(rows[0].includes("The word “through”Back on the list"), rows[0]);
  isTrue(rows[0].includes("then 30 now 36"), rows[0]);
  isTrue(rows[0].includes("then 15% now 10%"), rows[0]);
  isFalse(rows[1].includes("Back on the list"));
  equal(r.getAllByRole("link").length, 2);
  equal(
    r.getAllByRole("link")[0].getAttribute("href"),
    "/learn?lesson=word%3Athrough",
  );
  isTrue(textOf("weak-spots").includes("your own average504%"));
  const shut = [...part("closed-spots")!.querySelectorAll("tbody tr")].map(
    (tr) => tr.textContent!,
  );
  isTrue(shut[0].includes("The letter m") && shut[0].includes("Closed Jun 9"));
  isTrue(shut[1].includes("The letter k") && shut[1].includes("Closed Jun 3"));
});

test("the averages the spots close at: one line, or one for each kind, and never one without its numbers", () => {
  const at = (speed: number) => ({
    average: { speed, missRate: 0.04, samples: 500 },
  });
  const him: Spot = { level: "word", value: "him" };
  const b: Spot = { level: "letter", value: "b" };
  const e: Spot = { level: "letter", value: "e" };
  const foot = (list: readonly WeakSpot[]) => {
    const r = render(
      <App>
        <Spots list={list} index={null} />
      </App>,
    );
    const lines = [...part("weak-spots")!.querySelectorAll("tfoot tr")].map(
      (tr) =>
        [...tr.querySelectorAll("th, td[data-of]")].map(
          (cell) => cell.textContent,
        ),
    );
    r.unmount();
    return lines;
  };
  deepEqual(foot([weak(him, at(250)), weak(b, at(250))]), [
    ["A spot closes at your own average", "50", "4%"],
  ]);
  deepEqual(foot([weak(him, at(300)), weak(b, at(250))]), [
    ["A letter closes at your own average", "50", "4%"],
    ["A word closes at your own average", "60", "4%"],
  ]);
  deepEqual(foot([weak(him, at(300)), weak(b, at(250)), weak(e, at(275))]), [
    ["A word closes at your own average", "60", "4%"],
  ]);
  deepEqual(foot([weak(b, at(250)), weak(e, at(275))]), []);
});

test("a spot the translation has too few verses for has no lesson to open", () => {
  const spot: Spot = { level: "word", value: "selah" };
  const r = render(
    <App>
      <Spots
        list={[weak(spot)]}
        index={{ pack: "bsb", verses: [], bySpot: {} }}
      />
    </App>,
  );
  equal(r.queryAllByRole("link").length, 0);
});

test("ISC-160: the answer is one line, with the score and one button beside it", () => {
  const r = render(
    <App>
      <AnswerPage records={typedInRead(40, 230)} index={null} />
    </App>,
  );
  const answer = part("answer")!;
  isTrue(
    ["better", "flat", "slipping"].includes(
      answer.getAttribute("data-answer")!,
    ),
  );
  isTrue(/\d+ words a minute typing the Bible/.test(textOf("answer")));
  isTrue(/\d+% of keys right/.test(textOf("answer")));
  equal(part("learn-glance")!.querySelectorAll(".gt-btn").length, 1);
  isNotNull(part("learn-glance")!.querySelector('[data-gt="score"]'));
  isNotNull(part("learn-weeks"));
  isNotNull(r.queryByRole("button", { name: "Learn settings" }));
});

test("ISC-160: with too little typed it says so, with no claim about the person", () => {
  render(
    <App>
      <AnswerPage records={typedInRead(40, 1)} index={null} />
    </App>,
  );
  isTrue(textOf("answer").startsWith("Too early to say1 verse typed in Read"));
  isTrue(textOf("answer").includes("At 200"));
  isFalse(/better$|slipping|flat/i.test(textOf("answer")));
});

test("with nothing on the list the button goes on in Read", () => {
  render(
    <App>
      <AnswerPage records={[]} index={null} />
    </App>,
  );
  isTrue(textOf("no-spots").includes("No weak spots named yet"));
  isNull(part("next-lesson"));
  isNull(part("learn-weeks"));
  isTrue(
    part("learn-glance")!
      .querySelector("a.gt-btn")!
      .getAttribute("href")!
      .startsWith("/read"),
  );
});
