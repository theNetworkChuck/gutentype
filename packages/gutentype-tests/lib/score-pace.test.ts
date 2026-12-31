/*
 * ISC-161, ISC-172 and ISC-182: the score shows from the first verse, and only the rank waits for 25. A verse typed faster than the server's limits counts toward no score, in the browser as on the
 * server, so the number a person sees is the one their account is ranked on.
 */
import { deepEqual, equal, ok } from "node:assert/strict";
import { mock, test } from "node:test";
import { Application } from "@fastr/core";
import { loadBook, Pack } from "@gutentype/content";
import {
  createKeysStore,
  keysAgreement,
  makeTypist,
  maxVerseWpm,
  minAverageKeyMs,
  openKeys,
  plausiblePace,
  replay,
  score,
  scoreMinimum,
  scoreOf,
  scorePath,
  type ScoreResponse,
  type TypedVerse,
} from "@gutentype/engine";
import { IDBFactory } from "fake-indexeddb";
import { findUser, kMain, startApp, TestContext } from "./server-harness.ts";

const context = new TestContext();
const text = (await loadBook(Pack.BSB, "john")).chapters[0][0];
const length = [...text].length;
const start = Date.UTC(2025, 0, 1);
const ref = { pack: "bsb", book: "john", chapter: 1, verse: 1 };

/** John 1:1 by a made-up person, a minute after the one before it. */
const typed = (n: number, wpm: number): TypedVerse =>
  makeTypist({ seed: n + 1, wpm, missRate: 0.05, jitter: 0 }).verse(
    ref,
    text,
    start + n * 60_000,
  );
const ordinary = Array.from({ length: 30 }, (_, n) => typed(n, 50));
const tooFast = Array.from({ length: 10 }, (_, n) => typed(30 + n, 400));

/** John 1:1 in exactly this many milliseconds. */
const lasting = (n: number, time: number): TypedVerse => {
  const each = Math.floor(time / (length - 1));
  const keys = [...text].map((expected, i) => ({
    expected,
    ms: i === 0 ? 0 : each,
  }));
  keys.at(-1)!.ms += time - each * (length - 1);
  return { ...ref, finishedAt: start + n * 60_000, touch: false, keys };
};

/** One signed-in browser that has agreed: types these, sends them, and asks for the account's score. */
async function upload(
  t: { after: (fn: () => void) => void },
  rows: readonly TypedVerse[],
) {
  const request = startApp(context.get(Application, kMain));
  const user = await findUser("user1@keybr.com");
  await request.become(user.id!);
  const { id } = user.toDetails();
  const answers: number[] = [];
  const ask = async (path: string, init: RequestInit) => {
    const put = init.method === "PUT";
    let call = put ? request.PUT(path) : request.GET(path);
    for (const [name, value] of Object.entries(
      init.headers as Record<string, string>,
    )) {
      call = call.header(name, value);
    }
    const { status, body } = await (put
      ? call.send(init.body as string)
      : call.send());
    if (put) answers.push(status);
    const answer = await body.text();
    return new Response(status === 204 ? null : answer, { status });
  };
  const fetching = mock.method(globalThis, "fetch", ask);
  keysAgreement.give(id);
  t.after(() => {
    fetching.mock.restore();
    keysAgreement.forget(id);
  });
  const store = createKeysStore(new IDBFactory());
  for (const row of rows) store.record(row);
  equal(await openKeys({ id }, store), "synced");
  const response = await ask(scorePath, {
    headers: { "X-Gutentype-Account": id },
  });
  const server = (await response.json()) as ScoreResponse;
  return { id, store, answers, server };
}

test("ten verses at 400 words a minute move neither the score nor the count of keyboard verses", () => {
  const before = score(ordinary);
  equal(before.keyboardVerses, 30);
  deepEqual(score([...ordinary, ...tooFast]), before);
  equal(score([...ordinary.slice(0, 20), ...tooFast]).remaining, 5);
  const only = score(tooFast);
  equal(only.score, null);
  equal(only.remaining, 25);
  equal(only.needsKeyboard, false, "they were typed on a keyboard");
});

test("the browser has a score from the first verse, and the server ranks none before the 25th", async (t) => {
  const [first] = ordinary;
  const one = score([first]);
  equal(one.score, scoreOf(replay(first).speed, replay(first).accuracy));
  equal(one.keyboardVerses, 1);
  equal(one.remaining, scoreMinimum - 1);
  const { store, server } = await upload(t, ordinary.slice(0, 24));
  const local = score(store.getSnapshot().records);
  equal(local.score, score(ordinary.slice(0, 24)).score);
  ok(local.score! > 0);
  equal(local.remaining, 1);
  equal(server.keyboardVerses, 24);
  equal(server.score, null);
  equal(score(ordinary.slice(0, scoreMinimum)).remaining, 0);
});

test("the browser's score is the server's for the same upload, and keeps the verses the server refused for their pace", async (t) => {
  const rows = [...ordinary, ...tooFast];
  const { id, store, answers, server } = await upload(t, rows);
  const { records } = store.getSnapshot();
  const local = score(records);
  equal(local.score, server.score);
  equal(local.keyboardVerses, server.keyboardVerses);
  equal(server.keyboardVerses, ordinary.length);
  equal(records.length, rows.length);
  deepEqual(await store.unsent(id), []);
  deepEqual(answers, [200]);
});

test("a verse exactly at the limit counts on both sides, and one a millisecond faster on neither", async (t) => {
  const limit = (length * 12_000) / maxVerseWpm;
  const at = lasting(30, limit);
  const over = lasting(31, limit - 1);
  equal(replay(at).time, limit);
  equal(plausiblePace(at), true);
  equal(plausiblePace(over), false);
  // Words a minute is the stricter of the two limits, so the least time a key passes that one alone.
  equal(plausiblePace(lasting(32, length * minAverageKeyMs)), false);
  const { store, server } = await upload(t, [...ordinary, at, over]);
  const local = score(store.getSnapshot().records);
  equal(local.keyboardVerses, 31);
  equal(server.keyboardVerses, 31);
  equal(local.score, server.score);
});
