/*
 * The front page is the challenge (ISC-98, ISC-102, ISC-135): the first heading, the counter, Start or Continue, the 66
 * books and the way to Learn, for a new person and for one 40 days in, on a phone and on a desktop.
 */
import { afterEach, mock, test } from "node:test";
import { fakeAdapter } from "@fastr/fetch";
import {
  type BibleView,
  countBible,
  daysStore,
  findNextVerse,
  ScoreReadout,
  type ScoreView,
  type TypedVerse,
} from "@gutentype/challenge";
import {
  fortyDaysRows,
  newPersonRows,
} from "@gutentype/challenge/lib/fixtures.ts";
import { Pack } from "@gutentype/content";
import {
  type KeysSnapshot,
  keysStore,
  score,
  type TypedVerse as EngineTypedVerse,
} from "@gutentype/engine";
import { readProgress, useHistoryScore } from "@gutentype/read";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Route, Routes, useLocation } from "react-router";
import { deepEqual, equal, isFalse, isNull, isTrue } from "rich-assert";
import { GutentypeHome, GutentypeLayout, HomeView } from "./index.ts";
import { TestProviders } from "./providers.test-helper.tsx";

afterEach(cleanup);

const viewOf = (
  rows: readonly TypedVerse[],
  pack = Pack.BSB,
  pending = false,
): BibleView => ({
  count: countBible(rows, pack),
  next: findNextVerse(rows, pack),
  pending,
});

function show(view: BibleView, score?: ScoreView) {
  const { container } = render(
    <TestProviders>
      <GutentypeLayout path="/">
        <HomeView view={view} score={score} />
      </GutentypeLayout>
    </TestProviders>,
  );
  const main = container.querySelector("main")!;
  return {
    container,
    main,
    one: (selector: string) => main.querySelector<HTMLElement>(selector)!,
    text: main.textContent!.replace(/\s+/g, " "),
  };
}

test("a new person reads the challenge, its size and Start at John 1:1", () => {
  const { container, main, one, text } = show(viewOf(newPersonRows()));
  equal(container.querySelectorAll("h1").length, 1);
  equal(
    main.querySelector("h1, h2, h3")!.textContent,
    "Type the whole Bible",
    "the first heading is the challenge",
  );
  isTrue(text.includes("31,086"));
  equal(one('[data-gt="continue"]').textContent, "Start at John 1:1");
  equal(
    one('[data-gt="continue"]').getAttribute("href"),
    "/read/john/1?verse=1",
  );
  const learn = one('[data-gt="learn-link"]');
  isTrue(
    learn.textContent!.includes(
      "Can’t touch-type yet? Learn teaches the keys a few at a time, with words from the Bible.",
    ),
  );
  equal(learn.querySelector("a")!.getAttribute("href"), "/learn");
});

test("a person 40 days in reads the count and goes on where they stopped", () => {
  const { one, text } = show(viewOf(fortyDaysRows()));
  equal(one('[data-gt="bible-counter"]').dataset.typed, "1872");
  isTrue(text.includes("1,872"));
  isTrue(text.includes("31,086"));
  equal(one('[data-gt="continue"]').textContent, "Continue at Genesis 13:11");
  isFalse(text.includes("Can’t touch-type yet?"));
  equal(
    one('[data-gt="learn-link"] a').getAttribute("href"),
    "/learn",
    "Learn stays one press away",
  );
});

test("the total is the active translation's own", () => {
  isTrue(show(viewOf([], Pack.KJV)).text.includes("31,102"));
});

test("all 66 books stand on the page in Bible order, and each opens", () => {
  const { main } = show(viewOf(newPersonRows()));
  deepEqual(
    [...main.querySelectorAll('[data-gt="bible-shelf"] a')].map((a) =>
      a.getAttribute("href"),
    ),
    Pack.BSB.info.books.map(({ id }) => `/read/${id}`),
  );
});

test("ISC-115: no required book, rewards, scolding or claim about today before it is read", () => {
  for (const rows of [newPersonRows(), fortyDaysRows()]) {
    const { main, text } = show(viewOf(rows));
    isNull(
      /\b(must|unlock|locked|levels?|badges?|points?|missed|lost|broke|broken|failed|behind|streak|goal)\b/i.exec(
        text,
      ),
    );
    const rest = main.cloneNode(true) as HTMLElement;
    rest.querySelector('[data-gt="score"]')?.remove();
    isNull(/\b(rank\w*|scores?|leaderboards?)\b/i.exec(rest.textContent!));
    isNull(rest.querySelector('a[href$="/leaderboard"]'));
    cleanup();
  }
});

test("while the verses are read, the page makes no claim about the person", () => {
  const { text } = show(viewOf([], Pack.BSB, true));
  isFalse(text.includes("Can’t touch-type yet?"));
  isFalse(text.includes("Start at"));
});

test("a phone stays on the front page", async () => {
  const width = window.innerWidth;
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    writable: true,
    value: 390,
  });
  try {
    const Address = () => <output>{useLocation().pathname}</output>;
    const r = render(
      <TestProviders>
        <Routes>
          <Route path="/" element={<GutentypeHome />} />
        </Routes>
        <Address />
      </TestProviders>,
    );
    await r.findByRole("heading", { level: 1, name: "Type the whole Bible" });
    equal(r.getByRole("status").textContent, "/");
    equal(document.title, "Type the whole Bible · Gutentype");
    isTrue(
      r.container.querySelector(".gt-front > [data-gt=score]") != null,
      "the front page places the score beside the count",
    );
  } finally {
    window.innerWidth = width;
  }
});

test("ISC-161, ISC-162: front page score readout renders pending and waiting states beside the count", () => {
  const pending = show(viewOf(newPersonRows()), { state: "pending" });
  const pendingEl = pending.one(".gt-front > [data-gt=score]");
  equal(pendingEl.getAttribute("aria-busy"), "true");
  equal(pendingEl.dataset.score, undefined);
  isTrue(pendingEl.textContent!.includes("Gutentype score"));
  isTrue(pendingEl.textContent!.includes("Reading your verses"));
  cleanup();

  const waiting = show(viewOf(newPersonRows()), {
    state: "waiting",
    remaining: 25,
    touchOnly: false,
  });
  const waitingEl = waiting.one(".gt-front > [data-gt=score]");
  equal(waitingEl.dataset.score, undefined);
  isTrue(
    waitingEl.textContent!.includes("Type a verse in Read on a keyboard."),
  );
  cleanup();

  const touch = show(viewOf(newPersonRows()), {
    state: "waiting",
    remaining: 25,
    touchOnly: true,
  });
  const touchEl = touch.one(".gt-front > [data-gt=score]");
  isTrue(
    touchEl.textContent!.includes(
      "A score needs a keyboard. Type a verse in Read.",
    ),
  );
});

test("ISC-161, ISC-162: front page score readout shows account rank, spread rank, and score alone under 20 ranked", () => {
  const accountSame = show(viewOf(fortyDaysRows()), {
    state: "ready",
    score: 513,
    rank: { kind: "account", best: 513, place: 312, ranked: 2418 },
  });
  const el1 = accountSame.one(".gt-front > [data-gt=score]");
  equal(el1.dataset.score, "513");
  isTrue(el1.textContent!.includes("513"));
  isTrue(el1.textContent!.includes("Gutentype score"));
  const boardLink1 = el1.querySelector("a")!;
  equal(boardLink1.getAttribute("href"), "/leaderboard");
  equal(boardLink1.textContent, "312th of 2,418 people");
  isFalse(el1.textContent!.includes("Best"));
  cleanup();

  const accountHigherBest = show(viewOf(fortyDaysRows()), {
    state: "ready",
    score: 513,
    rank: { kind: "account", best: 580, place: 210, ranked: 2418 },
  });
  const el2 = accountHigherBest.one(".gt-front > [data-gt=score]");
  equal(el2.dataset.score, "513");
  isTrue(el2.textContent!.includes("210th of 2,418 people"));
  isTrue(el2.textContent!.includes("Best 580"));
  cleanup();

  const spread = show(viewOf(fortyDaysRows()), {
    state: "ready",
    score: 513,
    rank: { kind: "spread", place: 312, ranked: 2418 },
  });
  const el3 = spread.one(".gt-front > [data-gt=score]");
  equal(el3.dataset.score, "513");
  isTrue(el3.textContent!.includes("Would be 312th of 2,419."));
  const signInLink = el3.querySelector("a")!;
  equal(signInLink.getAttribute("href"), "/account");
  equal(signInLink.textContent, "Sign in to be ranked");
  cleanup();

  for (const rank of [
    null,
    { kind: "account", best: 513, place: 5, ranked: 19 } as const,
    { kind: "spread", place: 5, ranked: 19 } as const,
  ]) {
    const alone = show(viewOf(fortyDaysRows()), {
      state: "ready",
      score: 513,
      rank,
    });
    const el = alone.one(".gt-front > [data-gt=score]");
    equal(el.dataset.score, "513");
    isTrue(el.textContent!.includes("513"));
    isNull(el.querySelector("a"));
    isFalse(el.textContent!.includes("people"));
    isFalse(el.textContent!.includes("Would be"));
    cleanup();
  }
});

const sampleVerseText =
  "In the beginning God created the heavens and the earth.";

function makeKeyboardVerses(
  count: number,
  msPerChar: number,
  startTs = 1_700_000_000_000,
): EngineTypedVerse[] {
  const keys = [...sampleVerseText].map((expected, index) => ({
    expected,
    ms: index === 0 ? 0 : msPerChar,
  }));
  return Array.from({ length: count }, (_, index) => ({
    pack: Pack.BSB.id,
    book: "genesis",
    chapter: 1,
    verse: index + 1,
    finishedAt: startTs + index * 10_000,
    touch: false,
    keys,
  }));
}

function ScoreProbe() {
  return <ScoreReadout view={useHistoryScore()} />;
}

test("ISC-161, ISC-162: GutentypeHome passes the live useHistoryScore value into HomeView", async () => {
  const snapshot: KeysSnapshot = {
    owner: null,
    records: makeKeyboardVerses(30, 240),
    pending: false,
    temporary: false,
  };
  mock.method(keysStore, "getSnapshot", () => snapshot);
  mock.method(keysStore, "subscribe", () => () => {});
  mock.method(keysStore, "load", async () => {});
  fakeAdapter.reset();
  fakeAdapter.on.GET("/_/gutentype/spread").replyWith("", { status: 204 });
  try {
    const probe = render(
      <TestProviders>
        <ScoreProbe />
      </TestProviders>,
    );
    await act(async () => {});
    await waitFor(() => {
      const el = probe.container.querySelector<HTMLElement>("[data-gt=score]")!;
      isNull(el.getAttribute("aria-busy"));
      isTrue(/^\d+$/.test(el.dataset.score ?? ""));
    });
    const expectedScore =
      probe.container.querySelector<HTMLElement>("[data-gt=score]")!.dataset
        .score!;
    cleanup();

    const home = render(
      <TestProviders>
        <GutentypeHome />
      </TestProviders>,
    );
    await act(async () => {});
    await waitFor(() => {
      const el = home.container.querySelector<HTMLElement>(
        ".gt-front > [data-gt=score]",
      )!;
      isNull(el.getAttribute("aria-busy"));
      equal(el.dataset.score, expectedScore);
    });
  } finally {
    fakeAdapter.reset();
    mock.restoreAll();
  }
});

test("ISC-161, ISC-162: GutentypeHome transitions from pending to ready score alone when under 20 ranked", async () => {
  let resolveScore!: (next: ScoreView) => void;
  const readyPromise = new Promise<ScoreView>((resolve) => {
    resolveScore = resolve;
  });
  function useAsyncScore(): ScoreView {
    const [view, setView] = useState<ScoreView>({ state: "pending" });
    useEffect(() => {
      let active = true;
      void readyPromise.then((next) => {
        if (active) setView(next);
      });
      return () => {
        active = false;
      };
    }, []);
    return view;
  }

  const r = render(
    <TestProviders>
      <GutentypeHome readScore={useAsyncScore} />
    </TestProviders>,
  );
  const el = r.container.querySelector<HTMLElement>(
    ".gt-front > [data-gt=score]",
  )!;
  equal(el.getAttribute("aria-busy"), "true");
  equal(el.dataset.score, undefined);

  await act(async () => {
    resolveScore({ state: "ready", score: 753, rank: null });
    await readyPromise;
  });
  isNull(el.getAttribute("aria-busy"));
  equal(el.dataset.score, "753");
  isTrue(el.textContent!.includes("753"));
  isNull(el.querySelector("a"));
});

test("ISC-161: GutentypeHome score responds to keyboard records and ignores read progress and daily streak", async () => {
  let snapshot: KeysSnapshot = {
    owner: null,
    records: makeKeyboardVerses(30, 240),
    pending: false,
    temporary: false,
  };
  const listeners = new Set<() => void>();
  mock.method(keysStore, "getSnapshot", () => snapshot);
  mock.method(keysStore, "subscribe", (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  });
  mock.method(keysStore, "load", async () => {});

  function useLiveStoreScore(): ScoreView {
    const snap = useSyncExternalStore(
      keysStore.subscribe,
      keysStore.getSnapshot,
    );
    if (snap.pending) return { state: "pending" };
    const result = score(snap.records);
    if (result.score == null) {
      return {
        state: "waiting",
        remaining: result.remaining,
        touchOnly: result.needsKeyboard,
      };
    }
    return { state: "ready", score: result.score, rank: null };
  }

  try {
    const r = render(
      <TestProviders>
        <GutentypeHome readScore={useLiveStoreScore} />
      </TestProviders>,
    );
    const el = r.container.querySelector<HTMLElement>(
      ".gt-front > [data-gt=score]",
    )!;
    const initialScore = el.dataset.score!;
    isTrue(/^\d+$/.test(initialScore));

    act(() => {
      snapshot = {
        ...snapshot,
        records: makeKeyboardVerses(30, 150),
      };
      for (const listener of listeners) listener();
    });
    const updatedScore = el.dataset.score!;
    isTrue(
      updatedScore !== initialScore,
      "mutating keysStore records must change the displayed score",
    );
    const updatedText = el.textContent;

    await act(async () => {
      await readProgress.load(Pack.BSB.id);
      for (const row of fortyDaysRows().slice(0, 10)) {
        readProgress.record(row);
      }
      await readProgress.settled();
      await daysStore.load();
      await daysStore.setGoal(15);
      await daysStore.add(15 * 60_000);
    });

    equal(el.dataset.score, updatedScore);
    equal(el.textContent, updatedText);
  } finally {
    mock.restoreAll();
  }
});

test("ISC-182, ISC-195: front page shows score from the first verse while rank still waits for 25", () => {
  const first = show(viewOf(newPersonRows()), {
    state: "ready",
    score: 780,
    rank: null,
    detail: {
      standing: { score: 780, verses: 1, before: null, range: null },
      toRank: 24,
      notSaved: false,
    },
  });
  const el = first.one(".gt-front > [data-gt=score]");
  equal(el.dataset.score, "780");
  isTrue(el.textContent!.includes("from 1 verse"));
  isTrue(el.textContent!.includes("Why it moved"));
  isTrue(el.textContent!.includes("24 more verses to be ranked"));
});
