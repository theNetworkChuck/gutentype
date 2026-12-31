/*
 * ISC-155, ISC-158, ISC-161: typing a single verse in Read moves both the
 * whole-Bible verse count and the Gutentype score; non-Read activity moves
 * neither. Replaces the second half of the removed ten-lessons proof.
 */
import { afterEach, beforeEach, mock, test } from "node:test";
import { fakeAdapter } from "@fastr/fetch";
import {
  BibleCounter,
  daysStore,
  ScoreReadout,
  useBibleView,
} from "@gutentype/challenge";
import { Pack } from "@gutentype/content";
import {
  createKeysStore,
  keysStore,
  makeTypist,
  score,
  type TypedVerse,
  verseNumbers,
} from "@gutentype/engine";
import { IdbReadRows, readProgress, useHistoryScore } from "@gutentype/read";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { equal, isNull, isTrue } from "rich-assert";
import { TestProviders } from "../providers.test-helper.tsx";

const VERSE_TEXT = "In the beginning God created the heavens and the earth.";

function makeReadTyping(
  verse: number,
  wpm: number,
  finishedAt: number,
): {
  readonly record: TypedVerse;
  readonly row: {
    readonly pack: string;
    readonly book: string;
    readonly chapter: number;
    readonly verse: number;
    readonly speed: number;
    readonly accuracy: number;
    readonly ts: number;
  };
} {
  const typist = makeTypist({ seed: 155 + verse, wpm, missRate: 0.01 });
  const ref = { pack: Pack.BSB.id, book: "genesis", chapter: 1, verse };
  const record = typist.verse(ref, VERSE_TEXT, finishedAt, false);
  const nums = verseNumbers(record);
  return {
    record,
    row: {
      ...ref,
      speed: nums.speed,
      accuracy: nums.accuracy,
      ts: finishedAt,
    },
  };
}

function LiveReadCounterAndScore() {
  const bible = useBibleView(readProgress, Pack.BSB);
  const scoreView = useHistoryScore();
  return (
    <>
      <BibleCounter view={bible} />
      <ScoreReadout view={scoreView} />
    </>
  );
}

beforeEach(async () => {
  const store = createKeysStore(null);
  for (const key of Object.keys(store) as (keyof typeof store)[]) {
    mock.method(keysStore, key, store[key]);
  }
  const idb = new IdbReadRows(null);
  await idb.clear();
  fakeAdapter.reset();
  fakeAdapter.on.GET("/_/gutentype/spread").replyWith("", { status: 204 });
});

afterEach(() => {
  cleanup();
  mock.restoreAll();
  fakeAdapter.reset();
});

test("ISC-155, ISC-158, ISC-161: a single verse typed in Read moves both the verse count and the score", async () => {
  const baseTs = 1_767_000_000_000;
  const initial = Array.from({ length: 25 }, (_, index) =>
    makeReadTyping(index + 1, 95, baseTs + index * 10_000),
  );
  for (const item of initial) {
    readProgress.record(item.row);
    keysStore.record(item.record);
  }
  await readProgress.settled();
  await keysStore.settled();

  const view = render(
    <TestProviders>
      <LiveReadCounterAndScore />
    </TestProviders>,
  );

  const counterEl = () =>
    view.container.querySelector<HTMLElement>('[data-gt="bible-counter"]')!;
  const scoreEl = () =>
    view.container.querySelector<HTMLElement>('[data-gt="score"]')!;

  await waitFor(() => {
    isNull(scoreEl().getAttribute("aria-busy"));
    equal(Number(counterEl().dataset.typed), 25);
    isTrue(/^\d+$/.test(scoreEl().dataset.score ?? ""));
  });

  const beforeTyped = Number(counterEl().dataset.typed);
  const beforeScore = Number(scoreEl().dataset.score);
  equal(beforeScore, score(initial.map((item) => item.record)).score!);

  // Non-Read activity (streak minutes) moves neither the verse count nor the score.
  await act(() => daysStore.add(10 * 60_000));
  equal(Number(counterEl().dataset.typed), beforeTyped);
  equal(Number(scoreEl().dataset.score), beforeScore);

  // Typing one new verse in Read at a different speed moves BOTH the verse count and the score.
  const nextVerse = makeReadTyping(26, 35, baseTs + 26 * 10_000);
  await act(async () => {
    readProgress.record(nextVerse.row);
    keysStore.record(nextVerse.record);
    await readProgress.settled();
    await keysStore.settled();
  });

  await waitFor(() => {
    equal(Number(counterEl().dataset.typed), beforeTyped + 1);
    isTrue(Number(scoreEl().dataset.score) !== beforeScore);
  });

  const afterTyped = Number(counterEl().dataset.typed);
  const afterScore = Number(scoreEl().dataset.score);
  equal(afterTyped, 26);
  isTrue(afterScore < beforeScore);
  equal(
    afterScore,
    score([...initial.map((item) => item.record), nextVerse.record]).score!,
  );
});
