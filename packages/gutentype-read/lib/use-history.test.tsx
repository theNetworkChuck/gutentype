import { deepEqual, equal } from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { type ScoreView } from "@gutentype/challenge";
import { loadBook, Pack } from "@gutentype/content";
import {
  createKeysStore,
  keysStore,
  makeTypist,
  replay,
  score,
  type TypedVerse,
} from "@gutentype/engine";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { type VerseRow } from "./progress/rows.ts";
import {
  readProgress,
  ReadProgressStore,
  type ReadProgressView,
} from "./progress/store.ts";
import {
  historyPatienceMs,
  useHistory,
  useHistoryScore,
} from "./use-history.ts";

const { chapters } = await loadBook(Pack.BSB, "3-john");
const start = Date.UTC(2026, 11, 1);
const typist = makeTypist({ seed: 181, missRate: 0.05 });
const typed = (verse: number, at: number, touch = false): TypedVerse =>
  typist.verse(
    { pack: "bsb", book: "3-john", chapter: 1, verse },
    chapters[0][verse - 1],
    start + at * 60_000,
    touch,
  );
const rowOf = ({
  pack,
  book,
  chapter,
  verse,
  finishedAt,
  keys,
}: TypedVerse): VerseRow => {
  const { speed, accuracy } = replay({ keys });
  return { pack, book, chapter, verse, speed, accuracy, ts: finishedAt };
};

const globals = globalThis as typeof globalThis & { __PAGE_DATA__?: unknown };
const original = globals.__PAGE_DATA__;
let answer: () => void;
let stored: VerseRow[];

beforeEach(() => {
  globals.__PAGE_DATA__ = { user: null };
  const keys = createKeysStore(null);
  for (const key of Object.keys(keys) as (keyof typeof keys)[]) {
    mock.method(keysStore, key, keys[key]);
  }
  stored = [];
  const read = new Promise<void>((resolve) => {
    answer = resolve;
  });
  const progress = new ReadProgressStore({
    local: () => ({
      async read(pack) {
        await read;
        return stored.filter((row) => row.pack === pack);
      },
      async put() {},
      async drop() {},
      async erase() {},
    }),
    owner: () => null,
    served: null,
  });
  mock.method(readProgress, "load", (pack: string) => progress.load(pack));
  mock.method(readProgress, "view", (pack: string) => progress.view(pack));
  mock.method(readProgress, "record", (row: VerseRow) => progress.record(row));
  mock.method(readProgress, "subscribe", progress.subscribe);
});

afterEach(() => {
  cleanup();
  mock.restoreAll();
  globals.__PAGE_DATA__ = original;
});

test("ISC-181: the rows of every translation and the records are one history, each typing once", async () => {
  const both = typed(1, 3);
  const touch = typed(2, 4, true);
  const older = typed(1, 1);
  stored = [
    rowOf(both),
    rowOf(touch),
    { ...rowOf(typed(3, 2)), accuracy: 0.9 },
    { ...rowOf(typed(4, 0)), pack: "kjv" },
  ];
  for (const record of [older, both, touch]) keysStore.record(record);
  answer();
  const { result } = renderHook(() => useHistory({ texts: true }));
  equal(result.current.pending, true);
  await waitFor(() => equal(result.current.pending, false));
  const { history, rows, owner, complete, failed } = result.current;
  deepEqual(
    history.typings.map(({ pack, verse, record }) => [
      pack,
      verse,
      Boolean(record),
    ]),
    [
      ["kjv", 4, false],
      ["bsb", 1, true],
      ["bsb", 3, false],
      ["bsb", 1, true],
    ],
  );
  equal(history.withoutRecord, 2);
  deepEqual(history.leftOut, { touch: 1, refused: 0 });
  deepEqual([rows.length, owner, complete, failed], [4, null, true, false]);
  // The length of a verse without a record comes from the pack.
  const { length } = [...chapters[0][2]];
  equal(history.typings[2].length, length);
  equal(history.typings[2].missed, Math.round(length * 0.1));
});

test("ISC-181: the engine is told how many verses a chapter has, without those left out", async () => {
  answer();
  const { result } = renderHook(() => useHistory());
  const { versesIn } = result.current.history.facts;
  const john5 = { book: "john", chapter: 5 };
  equal(versesIn({ pack: "bsb", ...john5 }), 46);
  equal(versesIn({ pack: "kjv", ...john5 }), 47);
  equal(versesIn({ pack: "bsb", book: "3-john", chapter: 2 }), 0);
  equal(versesIn({ pack: "none", ...john5 }), 0);
  await waitFor(() => equal(result.current.complete, true));
});

test("every part of a page gets the same history, and a finished verse is in it at once", async () => {
  answer();
  const first = renderHook(() => useHistory());
  const second = renderHook(() => useHistory());
  await waitFor(() => equal(first.result.current.pending, false));
  await waitFor(() => equal(second.result.current.pending, false));
  equal(first.result.current.history, second.result.current.history);
  const record = typed(1, 1);
  act(() => {
    readProgress.record(rowOf(record));
    keysStore.record(record);
  });
  equal(first.result.current.history.typings.length, 1);
  equal(first.result.current.history.typings[0].record, record);
  equal(first.result.current.history, second.result.current.history);
});

test("ISC-199: a signed-in person's history is theirs before the server answers, and when it refuses", async (t) => {
  globals.__PAGE_DATA__ = {
    user: { id: "reader", externalId: [], email: "reader@example.com" },
  };
  let refuse = () => {};
  t.mock.method(
    globalThis,
    "fetch",
    () =>
      new Promise<Response>((resolve) => {
        refuse = () => resolve(new Response(null, { status: 403 }));
      }),
  );
  answer();
  const { result } = renderHook(() => useHistory());
  await act(async () => {});
  equal(result.current.owner, "reader");
  await act(async () => refuse());
  await waitFor(() => equal(result.current.pending, false));
  equal(keysStore.getSnapshot().owner, null);
  equal(result.current.owner, "reader");
});

test("ISC-181: a part of a page that asks for texts and one that does not get the same history", async () => {
  // A book no other test here loads: its text comes while both are on the page.
  const row = { ...rowOf(typed(1, 1)), book: "2-john", accuracy: 0.9 };
  stored = [row];
  answer();
  const plain = renderHook(() => useHistory());
  const texts = renderHook(() => useHistory({ texts: true }));
  await waitFor(() => equal(texts.result.current.pending, false));
  const { history } = texts.result.current;
  equal(typeof history.typings[0].missed, "number");
  equal(plain.result.current.history, history);
  plain.rerender();
  texts.rerender();
  equal(texts.result.current.history, history);
  equal(plain.result.current.history, history);
});

test("a page waits for the rows no longer than a few seconds, and says that they are not all there", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { result } = renderHook(() => useHistory());
  await act(async () => {});
  equal(result.current.pending, true);
  act(() => t.mock.timers.tick(historyPatienceMs));
  equal(result.current.pending, false);
  equal(result.current.complete, false);
});

test("ISC-181, ISC-182: the score is the history's, a verse without a record included, and it waits for the rows", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async (_path: string, _init?: RequestInit) =>
      new Response(null, { status: 204 }),
  );
  const records = Array.from({ length: 24 }, (_, i) =>
    typed((i % 14) + 1, i + 1),
  );
  for (const record of records) keysStore.record(record);
  const alone = { ...rowOf(typed(5, 0)), speed: 900 };
  stored = [alone];
  const { result } = renderHook(() => useHistoryScore());
  const now = (): ScoreView => result.current;
  await act(async () => {});
  equal(now().state, "pending");
  await act(async () => answer());
  await waitFor(() => equal(now().state, "ready"));
  const view = now();
  if (view.state !== "ready") throw new Error(view.state);
  equal(
    view.score,
    score([{ ...alone, finishedAt: alone.ts, touch: false }, ...records]).score,
  );
  // One record short of a rank, whatever the rows say, so nobody is asked for one.
  equal(view.detail?.toRank, 1);
  equal(view.detail?.notSaved, false);
  equal(view.rank, null);
});
