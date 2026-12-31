/*
 * Profile's whole-Bible counter, Gutentype score readout, and breakdown (ISC-99, ISC-108, ISC-161, ISC-115), on the
 * page itself and on Read's own store, in the browser of a person 40 days in.
 */
import { after, afterEach, mock, test } from "node:test";
import { fakeAdapter } from "@fastr/fetch";
import {
  countBible,
  daysStore,
  ScoreReadout,
  type ScoreView,
} from "@gutentype/challenge";
import { fortyDaysRows } from "@gutentype/challenge/lib/fixtures.ts";
import { scoreCopy } from "@gutentype/challenge/lib/score/copy.ts";
import { gutentypeProps, Pack } from "@gutentype/content";
import {
  type KeysSnapshot,
  keysStore,
  makeTypist,
  score as computeScore,
  scorePath,
  type TypedVerse,
} from "@gutentype/engine";
import { IdbReadRows } from "@gutentype/read/lib/progress/local.ts";
import { readProgress } from "@gutentype/read/lib/progress/store.ts";
import { useHistoryScore } from "@gutentype/read/lib/use-history.ts";
import { FakeIntlProvider } from "@keybr/intl";
import { type PageData, PageDataContext } from "@keybr/pages-shared";
import { FakePhoneticModel } from "@keybr/phonetic-model";
import { PhoneticModelLoader } from "@keybr/phonetic-model-loader";
import { FakeResultContext, type Result, ResultFaker } from "@keybr/result";
import { FakeSettingsContext, Settings } from "@keybr/settings";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import {
  type ReactNode,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import { MemoryRouter } from "react-router";
import { deepEqual, equal, isNotNull, isNull, isTrue } from "rich-assert";
import { ProfilePage } from "./ProfilePage.tsx";
import { WholeBible } from "./WholeBible.tsx";

const rows = fortyDaysRows();
const lessons = new ResultFaker().nextResultList(30);
const verseText = "In the beginning God created the heavens and the earth.";

function sampleKeyboardVerses(count: number): TypedVerse[] {
  const typist = makeTypist({
    seed: 1,
    wpm: 50,
    missRate: 0.02,
    jitter: 0.05,
  });
  const base = 1_700_000_000_000;
  return Array.from({ length: count }, (_, i) =>
    typist.verse(
      { pack: "bsb", book: "gen", chapter: 1, verse: i + 1 },
      verseText,
      base + i * 60_000,
      false,
    ),
  );
}

function seedKeysStore(initial: readonly TypedVerse[]) {
  let snapshot: KeysSnapshot = {
    owner: null,
    records: [...initial],
    pending: false,
    temporary: false,
  };
  const listeners = new Set<() => void>();
  mock.method(keysStore, "load", async () => {});
  mock.method(keysStore, "getSnapshot", () => snapshot);
  mock.method(keysStore, "subscribe", (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  });
  return {
    append(verse: TypedVerse) {
      snapshot = { ...snapshot, records: [...snapshot.records, verse] };
      for (const listener of listeners) {
        listener();
      }
    },
  };
}

/**
 * Stateful hook backed by keysStore and @gutentype/engine's real score():
 * starts pending on first draw, settles in an effect, and returns no place
 * (matching < 20 ranked people).
 */
function useLiveStoreScore(): ScoreView {
  const snap = useSyncExternalStore(keysStore.subscribe, keysStore.getSnapshot);
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    let alive = true;
    void keysStore.load().then(() => {
      if (alive) {
        setSettled(true);
      }
    });
    return () => {
      alive = false;
    };
  }, []);
  if (!settled || snap.pending) {
    return { state: "pending" };
  }
  const measured = computeScore(snap.records);
  if (measured.score == null) {
    return {
      state: "waiting",
      remaining: measured.remaining,
      touchOnly: measured.needsKeyboard,
    };
  }
  return { state: "ready", score: measured.score, rank: null };
}

function TestProviders({
  pack = Pack.BSB,
  initialResults = lessons,
  children,
}: {
  readonly pack?: Pack;
  readonly initialResults?: readonly Result[];
  readonly children: ReactNode;
}): ReactNode {
  return (
    <FakeIntlProvider>
      <PageDataContext.Provider value={{ publicUser: {} } as PageData}>
        <FakeSettingsContext
          initialSettings={new Settings().set(gutentypeProps.pack, pack)}
        >
          <FakeResultContext initialResults={initialResults}>
            <MemoryRouter>{children}</MemoryRouter>
          </FakeResultContext>
        </FakeSettingsContext>
      </PageDataContext.Provider>
    </FakeIntlProvider>
  );
}

function ScoreProbe(): ReactNode {
  return (
    <div data-testid="probe">
      <ScoreReadout view={useHistoryScore()} />
    </div>
  );
}

async function openProfile(
  pack = Pack.BSB,
  initialResults: readonly Result[] = lessons,
) {
  const r = render(
    <TestProviders pack={pack} initialResults={initialResults}>
      <ProfilePage />
    </TestProviders>,
  );
  await r.findByText("All time");
  await act(() => readProgress.settled());
  await act(async () => {});
  return r.container;
}

function counter(page: Element) {
  const all = page.querySelectorAll<HTMLElement>('[data-gt="bible-counter"]');
  equal(all.length, 1);
  const { typed, total } = all[0].dataset;
  return { typed: Number(typed), total: Number(total) };
}

function scoreReadout(page: Element) {
  const all = page.querySelectorAll<HTMLElement>('[data-gt="score"]');
  equal(all.length, 1);
  return all[0];
}

const rowsOf = (part: Element) => [
  ...part.querySelectorAll<HTMLElement>("[data-gt-book]"),
];

/** "329 of 1,533" as numbers. */
function outOf(text: string) {
  const [, typed, total] = /([\d,]+) of ([\d,]+)/.exec(text)!;
  const number = (digits: string) => Number(digits.replaceAll(",", ""));
  return { typed: number(typed), total: number(total) };
}

const sum = (parts: readonly { typed: number; total: number }[]) => ({
  typed: parts.reduce((all, { typed }) => all + typed, 0),
  total: parts.reduce((all, { total }) => all + total, 0),
});

test.before(async () => {
  PhoneticModelLoader.loader = FakePhoneticModel.loader;
  const saved = new IdbReadRows();
  await saved.clear();
  await saved.put(rows);
});

after(() => {
  daysStore.close(); // The page asks for its days again as long as it is open.
});

afterEach(() => {
  cleanup();
  mock.restoreAll();
});

test("a person who has typed no verse sees 0 out of the whole Bible, before the Learn numbers", async () => {
  const nothing = { rows: [], loading: false };
  mock.method(readProgress, "view", () => nothing);
  const page = await openProfile();
  deepEqual(counter(page), { typed: 0, total: 31_086 });
  equal(rowsOf(page).length, 0);
  const bible = page.querySelector('[data-gt="whole-bible"]')!;
  const allTime = [...page.querySelectorAll("h2")].find(
    (h) => h.textContent === "All time",
  );
  isNotNull(allTime);
  isTrue(
    (bible.compareDocumentPosition(allTime!) &
      Node.DOCUMENT_POSITION_FOLLOWING) !==
      0,
  );
});

test("the counter is the one count, broken down by testament and by all 66 books in Bible order", async () => {
  const page = await openProfile();
  const count = countBible(rows, Pack.BSB);
  equal(count.typed, 1_872);
  deepEqual(counter(page), { typed: count.typed, total: count.total });

  const parts = [...page.querySelectorAll("[data-gt-testament]")];
  deepEqual(
    parts.map((part) => part.querySelector("h3")!.textContent),
    ["Old Testament", "New Testament"],
  );
  // The books started, until the rest are asked for.
  equal(rowsOf(page).length, 9);
  for (const part of parts) {
    fireEvent.click(part.querySelector("button")!);
  }
  deepEqual(
    rowsOf(page).map(({ dataset }) => dataset.gtBook),
    Pack.BSB.info.books.map(({ id }) => id),
  );
  deepEqual(
    parts.map((part) => rowsOf(part).length),
    [39, 27],
  );
  for (const part of parts) {
    deepEqual(
      sum(rowsOf(part).map((row) => outOf(row.textContent!))),
      outOf(part.querySelector(".gt-bybook__n")!.textContent!),
    );
  }
  deepEqual(
    sum(rowsOf(page).map((row) => outOf(row.textContent!))),
    counter(page),
  );
});

test("the counter stands under its name with the strip of all 66 books, and leads the band", async () => {
  const page = await openProfile();
  const bible = page.querySelector('[data-gt="whole-bible"]')!;
  equal(bible.querySelector("h2")!.textContent, "The whole Bible");
  equal(
    bible
      .querySelector('.gt-tally [data-gt="bible-strip"]')!
      .getAttribute("aria-label"),
    "5 of 66 books finished, 4 in progress",
  );
  deepEqual(
    [...bible.querySelectorAll(".gt-bybook__n b")].map((b) => b.textContent),
    ["674", "1,198"],
  );
  isTrue(
    page
      .querySelector(".gt-band__stats")!
      .textContent!.startsWith("1,872 of 31,086 verses typed"),
  );
});

for (const [state, words] of [
  [{ loading: true }, "Counting verses"],
  [{ loading: false, failed: true }, "Not loaded"],
] as const) {
  test(`while the verses are not known, the band, the strip and the testaments say "${words}" and no number`, async () => {
    const view = { rows: [], ...state };
    mock.method(readProgress, "view", () => view);
    const page = await openProfile();
    const bible = page.querySelector('[data-gt="whole-bible"]')!;
    equal(bible.querySelectorAll('.gt-ribbon [data-state="wait"]').length, 66);
    deepEqual(
      [...bible.querySelectorAll(".gt-bybook__n")].map((n) => n.textContent),
      [words, words],
    );
    const band = page.querySelector(".gt-band__stats")!.textContent!;
    isTrue(band.startsWith(words));
    isTrue(!/\d of [\d,]+ verses/.test(band + bible.textContent));
  });
}

test("a new verse raises the counter by one at once, and a verse typed again does not", async () => {
  const page = await openProfile();
  const { typed } = counter(page);
  const verse = {
    pack: "bsb",
    book: "jude",
    chapter: 1,
    verse: 1,
    speed: 250,
    accuracy: 1,
    ts: Date.now(),
  };
  act(() => readProgress.record(verse));
  equal(counter(page).typed, typed + 1);
  act(() => readProgress.record({ ...verse, ts: verse.ts + 1 }));
  equal(counter(page).typed, typed + 1);
  act(() => readProgress.record({ ...verse, pack: "kjv" }));
  equal(counter(page).typed, typed + 1);
});

test("the total is the active translation's", async () => {
  equal(counter(await openProfile(Pack.KJV)).total, 31_102);
});

test("ISC-161, ISC-115: Profile's Bible section renders the default-size ScoreReadout from useHistoryScore() beside the counter and above the strip", async () => {
  seedKeysStore(sampleKeyboardVerses(30));
  const page = await openProfile();
  const bible = page.querySelector('[data-gt="whole-bible"]')!;
  const tally = bible.querySelector(".gt-tally")!;
  const bibleCounter = tally.querySelector<HTMLElement>(
    '[data-gt="bible-counter"]',
  );
  const score = scoreReadout(page);
  const strip = tally.querySelector<HTMLElement>('[data-gt="bible-strip"]');

  isNotNull(bibleCounter);
  isNotNull(strip);
  isTrue(tally.contains(score));
  // Default "line" size beside the counter, not the "side" variant.
  isTrue(score.classList.contains("gt-score--line"));
  isTrue(!score.classList.contains("gt-score--side"));
  // Counter -> ScoreReadout -> BibleStrip in DOM order.
  isTrue(
    (bibleCounter!.compareDocumentPosition(score) &
      Node.DOCUMENT_POSITION_FOLLOWING) !==
      0,
  );
  isTrue(
    (score.compareDocumentPosition(strip!) &
      Node.DOCUMENT_POSITION_FOLLOWING) !==
      0,
  );

  // Driven by the one useHistoryScore() hook (probed inside a React component so real hooks work).
  const probe = render(
    <TestProviders>
      <ScoreProbe />
    </TestProviders>,
  );
  await act(async () => {});
  const probeScore = scoreReadout(probe.container);
  isTrue(/^\d+$/.test(score.dataset.score ?? ""));
  equal(score.dataset.score, probeScore.dataset.score);
  equal(score.textContent, probeScore.textContent);
  isTrue(score.textContent!.includes(scoreCopy.label));
  equal(
    score.querySelector("a")?.getAttribute("href") ?? null,
    probeScore.querySelector("a")?.getAttribute("href") ?? null,
  );

  // ISC-115: no levels, badges, points, or scolding in the Bible section.
  isTrue(
    !/\b(level|levels|badge|badges|point|points|missed a day|broke your streak)\b/i.test(
      bible.textContent ?? "",
    ),
  );
});

test("ISC-161: score readout reacts to keyboard verses, while Bible verses, streak minutes, and Learn results change nothing", async () => {
  const initialVerses = sampleKeyboardVerses(30);
  const store = seedKeysStore(initialVerses);

  // 1. Live stateful hook on WholeBible: starts pending, settles to real score with no place (< 20 ranked).
  const live = render(
    <TestProviders pack={Pack.BSB} initialResults={lessons}>
      <WholeBible readScore={useLiveStoreScore} />
    </TestProviders>,
  );
  equal(scoreReadout(live.container).getAttribute("aria-busy"), "true");
  equal(scoreReadout(live.container).hasAttribute("data-score"), false);
  await act(() => readProgress.settled());
  await act(async () => {});

  const expectedInitial = computeScore(initialVerses).score!;
  const initialRendered = scoreReadout(live.container);
  equal(initialRendered.dataset.score, String(expectedInitial));
  isNull(initialRendered.querySelector("a"));

  // Positive sensitivity: appending a slower keyboard TypedVerse changes the rendered score.
  const slowTypist = makeTypist({
    seed: 99,
    wpm: 15,
    missRate: 0.15,
    jitter: 0.05,
  });
  const slowVerse = slowTypist.verse(
    { pack: "bsb", book: "gen", chapter: 2, verse: 1 },
    verseText,
    1_700_000_000_000 + 31 * 60_000,
    false,
  );
  act(() => store.append(slowVerse));
  const afterKeystroke = Number(scoreReadout(live.container).dataset.score);
  isTrue(afterKeystroke < expectedInitial);

  // Invariance on WholeBible with the live hook:
  const liveScore = scoreReadout(live.container).dataset.score;
  const liveText = scoreReadout(live.container).textContent;
  const typedBefore = counter(live.container).typed;

  // Recording a verse in Read's counter store raises the counter but changes the score by 0.
  act(() =>
    readProgress.record({
      pack: "bsb",
      book: "jude",
      chapter: 1,
      verse: 2,
      speed: 250,
      accuracy: 1,
      ts: Date.now(),
    }),
  );
  equal(counter(live.container).typed, typedBefore + 1);
  equal(scoreReadout(live.container).dataset.score, liveScore);
  equal(scoreReadout(live.container).textContent, liveText);

  // Adding streak minutes changes the score by 0.
  await act(() => daysStore.add(30 * 60_000));
  equal(scoreReadout(live.container).dataset.score, liveScore);
  equal(scoreReadout(live.container).textContent, liveText);

  // Rendering WholeBible with zero Learn lessons changes the score by 0.
  cleanup();
  const liveNoLessons = render(
    <TestProviders pack={Pack.BSB} initialResults={[]}>
      <WholeBible readScore={useLiveStoreScore} />
    </TestProviders>,
  );
  await act(() => readProgress.settled());
  await act(async () => {});
  equal(scoreReadout(liveNoLessons.container).dataset.score, liveScore);
  equal(scoreReadout(liveNoLessons.container).textContent, liveText);

  // 2. Full ProfilePage via openProfile with seeded keysStore:
  cleanup();
  const page = await openProfile(Pack.BSB, lessons);
  const before = scoreReadout(page).dataset.score;
  const beforeText = scoreReadout(page).textContent;
  const pageTypedBefore = counter(page).typed;
  isTrue(/^\d+$/.test(before ?? ""));

  act(() =>
    readProgress.record({
      pack: "bsb",
      book: "jude",
      chapter: 1,
      verse: 3,
      speed: 250,
      accuracy: 1,
      ts: Date.now(),
    }),
  );
  equal(counter(page).typed, pageTypedBefore + 1);
  equal(scoreReadout(page).dataset.score, before);
  equal(scoreReadout(page).textContent, beforeText);

  await act(() => daysStore.add(30 * 60_000));
  equal(scoreReadout(page).dataset.score, before);
  equal(scoreReadout(page).textContent, beforeText);

  cleanup();
  const noLessons = await openProfile(Pack.BSB, []);
  equal(scoreReadout(noLessons).dataset.score, before);
  equal(scoreReadout(noLessons).textContent, beforeText);
});

test("ISC-164: under the score, a signed-in person with a listed name reads it and can change it; nobody else gets the line", async () => {
  const user = { id: "user-1" } as NonNullable<PageData["user"]>;
  for (const [signedIn, listed, words] of [
    [true, "Marginalia", "On the leaderboard as Marginalia Change name"],
    [true, null, ""],
    [false, "Marginalia", null],
  ] as const) {
    fakeAdapter.on.GET(scorePath).replyWith({ name: listed });
    const page = render(
      <FakeIntlProvider>
        <PageDataContext.Provider
          value={{ publicUser: {}, user: signedIn ? user : null } as PageData}
        >
          <FakeSettingsContext initialSettings={new Settings()}>
            <MemoryRouter>
              <WholeBible readScore={() => ({ state: "pending" })} />
            </MemoryRouter>
          </FakeSettingsContext>
        </PageDataContext.Provider>
      </FakeIntlProvider>,
    );
    await act(async () => {});
    const line = page.container.querySelector('[data-gt="listed-name"]');
    equal(line?.textContent ?? null, words);
    if (words) {
      equal(line!.querySelector("a")!.getAttribute("href"), "/account");
    }
    cleanup();
    fakeAdapter.reset();
  }
});

test("ISC-182, ISC-195: Profile shows a browser score from the first verse while rank waits for 25", async () => {
  const view = render(
    <TestProviders pack={Pack.BSB} initialResults={lessons}>
      <WholeBible
        readScore={() => ({
          state: "ready",
          score: 790,
          rank: null,
          detail: {
            standing: { score: 790, verses: 1, before: null, range: null },
            toRank: 24,
            notSaved: false,
          },
        })}
      />
    </TestProviders>,
  );
  await act(() => readProgress.settled());
  const el = scoreReadout(view.container);
  equal(el.dataset.score, "790");
  isTrue(el.textContent!.includes("from 1 verse"));
  isTrue(el.textContent!.includes("Why it moved"));
  isTrue(el.textContent!.includes("24 more verses to be ranked"));
});
