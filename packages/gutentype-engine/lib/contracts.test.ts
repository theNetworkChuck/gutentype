import { deepStrictEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import {
  compactVerse,
  expandVerse,
  keysAgreement,
  keysDbName,
  type KeysPage,
  keysPath,
  type KeysPut,
  keysStore,
  leaderboardPath,
  type LeaderboardResponse,
  makeTypist,
  namePath,
  type NameResponse,
  scorePath,
  type ScoreResponse,
  spreadPath,
  type SpreadResponse,
  syncKeys,
} from "./index.ts";

const typist = makeTypist({ seed: 150 });
const ref = { pack: "bsb", book: "john", chapter: 1, verse: 1 };
const record = typist.verse(ref, "Test sentence.", 10000);
const again = typist.verse(ref, "Test sentence.", 20000);

test("GET and PUT share compact rows and keep separate finishes of the same verse", () => {
  equal(keysPath, "/_/gutentype/keys");
  const put: KeysPut = {
    pack: ref.pack,
    rows: [compactVerse(record), compactVerse(again)],
  };
  const page: KeysPage = { rows: put.rows, next: null };
  deepStrictEqual(JSON.parse(JSON.stringify(page)).rows.map(expandVerse), [
    record,
    again,
  ]);
  equal(
    put.rows.some((row) => "speed" in row || "score" in row),
    false,
  );
});

test("the public spread and board have no account fields", () => {
  deepStrictEqual(
    [scorePath, spreadPath, leaderboardPath, namePath],
    ["score", "spread", "leaderboard", "name"].map(
      (name) => "/_/gutentype/" + name,
    ),
  );
  const score: ScoreResponse = {
    score: 311,
    best: 313,
    place: 1,
    ranked: 20,
    keyboardVerses: 125,
    name: "Example",
  };
  const spread: SpreadResponse = {
    ranked: 20,
    bands: [{ score: 313, count: 20 }],
  };
  const board: LeaderboardResponse = {
    top: [{ name: "Example", score: 313, place: 1 }],
    around: [],
  };
  const refused: NameResponse = { reason: "Choose another name." };
  equal(score.best, board.top[0].score);
  equal(spread.bands[0].count, score.ranked);
  equal("name" in refused, false);
  // These checks also fail at compile time if either public shape gains a private field.
  const fields: Record<keyof (typeof board.top)[number], true> = {
    name: true,
    score: true,
    place: true,
  };
  const band: Record<keyof (typeof spread.bands)[number], true> = {
    score: true,
    count: true,
  };
  deepStrictEqual(Object.keys(board.top[0]), Object.keys(fields));
  deepStrictEqual(Object.keys(spread.bands[0]), Object.keys(band));
});

test("the browser starts empty in a separate store, with no consent by default", async () => {
  equal(keysDbName, "gutentype-keystrokes");
  const unsubscribe = keysStore.subscribe(() => {});
  await keysStore.load();
  const snapshot = keysStore.getSnapshot();
  deepStrictEqual(snapshot.records, []);
  equal(snapshot.owner, null);
  equal(keysAgreement.has("example"), false);
  equal(await syncKeys(null, keysStore), "signed-out");
  unsubscribe();
});
