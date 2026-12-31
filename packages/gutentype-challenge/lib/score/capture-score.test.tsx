import { deepStrictEqual, equal, ok } from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import {
  accountHeader,
  agreeToKeys,
  compactVerse,
  createKeysStore,
  keysAgreement,
  keysPacks,
  keysPath,
  keysStore,
  makeTypist,
  score,
  scorePath,
  spreadPath,
} from "@gutentype/engine";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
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
  id: "reader",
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

test("ISC-161: SSR and the first client render are pending even with a warm store", async () => {
  const views: ScoreView[] = [];
  function Reader() {
    const view = useScore();
    views.push(view);
    return view.state;
  }
  await keysStore.load();
  equal(renderToStaticMarkup(<Reader />), "pending");
  const { result } = renderHook(Reader);
  deepStrictEqual(views[1], { state: "pending" });
  await waitFor(() => equal(result.current, "waiting"));
});

test("ISC-161, ISC-179: a guest's place updates from a single anonymous request, even after more typing", async (t) => {
  const get = t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      ranked: 20,
      bands: [
        { score: local, count: 12 },
        { score: local + 1, count: 8 },
      ],
    }),
  );
  const { result } = renderHook(useScore);
  await waitFor(() =>
    deepStrictEqual(result.current, {
      state: "waiting",
      remaining: 25,
      touchOnly: false,
    }),
  );
  act(() => keysStore.record({ ...records[0], finishedAt: 1, touch: true }));
  deepStrictEqual(result.current, {
    state: "waiting",
    remaining: 25,
    touchOnly: true,
  });
  act(() => records.slice(0, 24).forEach(keysStore.record));
  // Faster than the server counts: no nearer to a score.
  act(() =>
    keysStore.record(
      makeTypist({ seed: 4, wpm: 400 }).verse(ref, "Too fast a line.", 2),
    ),
  );
  deepStrictEqual(result.current, {
    state: "waiting",
    remaining: 1,
    touchOnly: false,
  });
  equal(get.mock.callCount(), 0);
  act(() => keysStore.record(records[24]));
  await waitFor(() =>
    deepStrictEqual(
      result.current,
      ready({ kind: "spread", place: 9, ranked: 20 }),
    ),
  );
  const [path, init] = get.mock.calls[0].arguments;
  equal(path, spreadPath);
  equal(init?.credentials, "omit");
  equal(init?.referrerPolicy, "no-referrer");
  equal(init?.headers, undefined);
  equal(init?.body, undefined);
  const quick = makeTypist({ seed: 9, wpm: 180, missRate: 0 }).verse(
    ref,
    "A faster line.",
    300000,
  );
  act(() => keysStore.record(quick));
  const now = score([...records, quick]).score!;
  ok(now > local + 1);
  deepStrictEqual(result.current, {
    state: "ready",
    score: now,
    rank: { kind: "spread", place: 1, ranked: 20 },
  });
  equal(get.mock.callCount(), 1);
});

test("ISC-179: an empty spread is never parsed and a failed request cannot hide a score", async (t) => {
  const empty = new Response(null, { status: 204 });
  const parse = t.mock.method(empty, "json");
  const get = t.mock.method(globalThis, "fetch", async () => empty);
  await keysStore.load();
  records.forEach(keysStore.record);
  const { result, unmount } = renderHook(useScore);
  await waitFor(() => deepStrictEqual(result.current, ready(null)));
  equal(get.mock.callCount(), 1);
  equal(parse.mock.callCount(), 0);
  unmount();
  get.mock.mockImplementation(async () => {
    throw new Error("offline");
  });
  const next = renderHook(useScore);
  await waitFor(() => deepStrictEqual(next.result.current, ready(null)));
  equal(get.mock.callCount(), 2);
});

test("ISC-162, ISC-167: only an agreed account asks for its rank, and the local score stays current", async (t) => {
  globals.__PAGE_DATA__ = { user: pageAccount };
  let agreed = false;
  t.mock.method(keysAgreement, "has", () => agreed);
  const arrival = t.mock.method(keysAgreement, "arrived", () => {});
  const get = t.mock.method(
    globalThis,
    "fetch",
    async (path: string, _init?: RequestInit) => {
      if (String(path).startsWith(keysPath))
        return Response.json({ rows: [], next: null });
      return Response.json({
        score: 1,
        best: 900,
        place: 2,
        ranked: 40,
        keyboardVerses: 25,
        name: null,
      });
    },
  );
  await keysStore.setOwner(pageAccount.id);
  await keysStore.merge(pageAccount.id, records);
  const unasked = renderHook(useScore);
  await waitFor(() => deepStrictEqual(unasked.result.current, ready(null)));
  // It asks for the record, once a translation: an account that already holds
  // keystrokes agreed in another browser, and is not asked again here. Nothing
  // about this browser's typing goes with it, and no rank or score is asked for.
  deepStrictEqual(
    get.mock.calls.map(({ arguments: [path, init] }) => [
      init?.method,
      path,
      init?.body,
    ]),
    keysPacks.map((pack) => ["GET", `${keysPath}?pack=${pack}`, undefined]),
  );
  equal(arrival.mock.calls[0].arguments[0]?.id, pageAccount.id);
  unasked.unmount();
  agreed = true;
  const { result } = renderHook(useScore);
  await waitFor(() =>
    deepStrictEqual(
      result.current,
      ready({ kind: "account", best: 900, place: 2, ranked: 40 }),
    ),
  );
  const request = get.mock.calls.find(
    (call) => call.arguments[0] === scorePath,
  );
  ok(request);
  equal(
    new Headers(request.arguments[1]?.headers).get(accountHeader),
    pageAccount.id,
  );
  equal(request.arguments[1]?.body, undefined);
  const next = typist.verse(ref, "Another finish.", 300000);
  await act(async () => {
    keysStore.record(next);
    await keysStore.settled();
  });
  const requests = () =>
    get.mock.calls.filter((call) => call.arguments[0] === scorePath);
  equal(requests().length, 1);
  await act(async () => keysStore.markSent(pageAccount.id, [next]));
  await waitFor(() => equal(requests().length, 2));
  await act(async () => keysStore.clear(pageAccount.id));
  equal(result.current.state, "unavailable");
});

test("ISC-161, ISC-167: verses typed signed out keep their score between signing in and agreeing", async (t) => {
  t.mock.method(keysAgreement, "has", () => false);
  t.mock.method(keysAgreement, "arrived", () => {});
  const get = t.mock.method(
    globalThis,
    "fetch",
    async (path: string, _init?: RequestInit) =>
      path === spreadPath
        ? new Response(null, { status: 204 })
        : Response.json({ rows: [], next: null }),
  );
  const guest = renderHook(useScore);
  act(() => records.forEach(keysStore.record));
  await waitFor(() => deepStrictEqual(guest.result.current, ready(null)));
  guest.unmount();

  globals.__PAGE_DATA__ = { user: pageAccount };
  const { result } = renderHook(useScore);
  await waitFor(() => equal(keysStore.getSnapshot().owner, pageAccount.id));
  await waitFor(() => deepStrictEqual(result.current, ready(null)));
  deepStrictEqual(await keysStore.unsent(pageAccount.id), []);
  ok(get.mock.calls.every((call) => call.arguments[1]?.method !== "PUT"));
});

test("ISC-161, ISC-162: the account's verses from another device can change the score, so it waits for them", async (t) => {
  const user = { ...pageAccount, id: "two-devices" };
  globals.__PAGE_DATA__ = { user };
  t.mock.method(keysAgreement, "has", () => true);
  t.mock.method(keysAgreement, "arrived", () => {});
  const elsewhere = makeTypist({ seed: 9, wpm: 180, missRate: 0 }).verse(
    ref,
    "A faster line.",
    300000,
  );
  let answer = () => {};
  const asked = new Promise<void>((resolve) => {
    answer = resolve;
  });
  t.mock.method(globalThis, "fetch", async (path: string) => {
    if (!path.startsWith(keysPath)) return new Response(null, { status: 503 });
    await asked;
    const rows = path.includes("bsb") ? [compactVerse(elsewhere)] : [];
    return Response.json({ rows, next: null });
  });
  await keysStore.setOwner(user.id);
  records.forEach(keysStore.record);
  await keysStore.settled();
  const seen: ScoreView[] = [];
  const { result } = renderHook(() => {
    const view = useScore();
    seen.push(view);
    return view;
  });
  await act(async () => {});
  equal(result.current.state, "pending");
  answer();
  const all = score([...records, elsewhere]).score!;
  ok(all !== local);
  await waitFor(() =>
    deepStrictEqual(result.current, { state: "ready", score: all, rank: null }),
  );
  ok(seen.every((view) => view.state !== "ready" || view.score === all));
});

test("ISC-161: the wait ends with the score when the account's request fails or is never answered", async (t) => {
  const user = { ...pageAccount, id: "slow-network" };
  globals.__PAGE_DATA__ = { user };
  t.mock.method(keysAgreement, "has", () => true);
  t.mock.method(keysAgreement, "arrived", () => {});
  const get = t.mock.method(
    globalThis,
    "fetch",
    async (_path: string, _init?: RequestInit): Promise<Response> => {
      throw new Error("offline");
    },
  );
  await keysStore.setOwner(user.id);
  records.forEach(keysStore.record);
  await keysStore.settled();
  // What this browser holds is the account's own already: there is nothing to send.
  await keysStore.markSent(user.id, records);
  const failed = renderHook(useScore);
  await waitFor(() => deepStrictEqual(failed.result.current, ready(null)));
  failed.unmount();

  get.mock.mockImplementation(
    (_path: string, init?: RequestInit) =>
      new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new Error("aborted"));
        });
      }),
  );
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const settle = () =>
    act(async () => {
      for (let i = 0; i < 5; i++) await new Promise(setImmediate);
    });
  const { result } = renderHook(useScore);
  await settle();
  equal(result.current.state, "pending");
  t.mock.timers.tick(20_000);
  await settle();
  deepStrictEqual(result.current, ready(null));
});

test("ISC-204, ISC-162: rank arrives without a reload after agreeing to keep keystrokes", async (t) => {
  const user = { ...pageAccount, id: "agree-without-reload" };
  globals.__PAGE_DATA__ = { user };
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
  await keysStore.setOwner(user.id);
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
    await agreeToKeys(user.id, keysStore);
  });
  await waitFor(() =>
    deepStrictEqual(
      result.current,
      ready({ kind: "account", best: 900, place: 2, ranked: 40 }),
    ),
  );
});
