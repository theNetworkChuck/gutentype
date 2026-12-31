import { deepStrictEqual, equal } from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import {
  agreeToKeys,
  createKeysStore,
  keysAgreement,
  keysStore,
  makeTypist,
  score,
  scorePath,
} from "@gutentype/engine";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { type ScoreView, useScore } from "./use-score.ts";

const typist = makeTypist({ seed: 161 });
const ref = { pack: "bsb", book: "john", chapter: 1, verse: 1 };
const records = Array.from({ length: 25 }, (_, i) =>
  typist.verse(ref, "One short line.", 10000 * (i + 1)),
);
const local = score(records).score!;
const globals = globalThis as typeof globalThis & { __PAGE_DATA__?: unknown };
const original = globals.__PAGE_DATA__;
const pageAccount = {
  id: "agree-without-reload",
  externalId: [],
  email: "reader@example.com",
};
const ready = (
  rank: Extract<ScoreView, { state: "ready" }>["rank"],
): ScoreView => ({ state: "ready", score: local, rank });

beforeEach(() => {
  const store = createKeysStore(null);
  for (const key of Object.keys(store) as (keyof typeof store)[]) {
    mock.method(keysStore, key, store[key]);
  }
  globals.__PAGE_DATA__ = { user: null };
});

afterEach(() => {
  cleanup();
  mock.restoreAll();
  globals.__PAGE_DATA__ = original;
});

test("ISC-204, ISC-162: rank arrives without a reload after agreeing to keep keystrokes", async (t) => {
  globals.__PAGE_DATA__ = { user: pageAccount };
  let agreed = false;
  t.mock.method(keysAgreement, "has", () => agreed);
  t.mock.method(keysAgreement, "give", () => {
    agreed = true;
  });
  t.mock.method(keysAgreement, "arrived", () => {});
  const get = t.mock.method(
    globalThis,
    "fetch",
    async (path: string, init?: RequestInit) => {
      if (path === scorePath) {
        return Response.json({ best: 900, place: 2, ranked: 40 });
      }
      if (init?.method === "PUT") {
        return new Response(null, { status: 204 });
      }
      return Response.json({ rows: [], next: null });
    },
  );
  await keysStore.setOwner(pageAccount.id);
  records.forEach(keysStore.record);
  await keysStore.settled();

  const { result } = renderHook(() => useScore());
  await waitFor(() => deepStrictEqual(result.current, ready(null)));
  equal(
    get.mock.calls.filter((call) => call.arguments[0] === scorePath).length,
    0,
  );

  // User presses "I agree": agreeToKeys sends the browser records and rank arrives without a reload.
  await act(async () => {
    await agreeToKeys(pageAccount.id, keysStore);
  });
  await waitFor(() =>
    deepStrictEqual(
      result.current,
      ready({ kind: "account", best: 900, place: 2, ranked: 40 }),
    ),
  );
});
