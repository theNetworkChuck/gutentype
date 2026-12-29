import { deepEqual, equal, match, throws } from "node:assert/strict";
import { test } from "node:test";
import { Application } from "@fastr/core";
import {
  accountHeader,
  scorePath,
  type ScoreResponse,
  spreadPath,
  type SpreadResponse,
} from "@gutentype/engine";
import { scoreTable } from "@gutentype/server";
import { rankFor } from "@gutentype/server/lib/rank.ts";
import { Model } from "objection";
import { scoreRow, withRankDatabase } from "./rank-fixtures.ts";
import { findUser, kMain, startApp, TestContext } from "./server-harness.ts";

const context = new TestContext();
const app = () => startApp(context.get(Application, kMain));

test("ISC-162: the score route ranks unnamed bests, including ties, ahead of lower bests", async () => {
  const request = app();
  const user = await findUser(1);
  await request.become(user.id!);
  const db = Model.knex();
  await db(scoreTable).insert([
    { ...scoreRow(1, 500), score: 200 },
    scoreRow(2, 500),
    scoreRow(3, 400),
  ]);
  const response = await request
    .GET(scorePath)
    .header(accountHeader, user.toDetails().id)
    .send();
  equal(response.status, 200);
  const { place, ranked } = await response.body.json<ScoreResponse>();
  deepEqual({ place, ranked }, { place: 1, ranked: 3 });
  deepEqual(await rankFor(2), { place: 1, ranked: 3 });
  deepEqual(await rankFor(3), { place: 3, ranked: 3 });
  await db(scoreTable).where({ user_id: 1 }).update({ dropped: true });
  deepEqual(await rankFor(1), { place: null, ranked: 2 });
  deepEqual(await rankFor(3), { place: 2, ranked: 2 });
  await db(scoreTable).where({ user_id: 2 }).delete();
  deepEqual(await rankFor(2), { place: null, ranked: 1 });
});

test("ISC-179: only ranked people count toward 20, and exact bands reproduce every place", async () => {
  const request = app();
  const db = Model.knex();
  const rows = Array.from({ length: 20 }, (_, i) =>
    scoreRow(i + 1, (i % 4) * 100),
  );
  await db(scoreTable).insert([
    ...rows.slice(0, 19),
    scoreRow(21, null),
    scoreRow(22, 800, true),
  ]);
  const read = async (status: number) => {
    const response = await request.GET(spreadPath).send();
    equal(response.status, status);
    equal(response.headers.get("Cache-Control"), "no-store");
    equal(response.headers.has("Set-Cookie"), false);
    return response.body;
  };
  equal(await (await read(204)).text(), "");
  deepEqual(await rankFor(21), { place: null, ranked: 19 });
  await db(scoreTable).insert(rows[19]);
  const spread = await (await read(200)).json<NonNullable<SpreadResponse>>();
  deepEqual(spread, {
    ranked: 20,
    bands: [300, 200, 100, 0].map((score) => ({ score, count: 5 })),
  });
  for (const { user_id, best } of rows) {
    const place: number =
      1 +
      spread.bands.reduce(
        (n, band) => n + (band.score > best! ? band.count : 0),
        0,
      );
    deepEqual(await rankFor(user_id), { place, ranked: 20 });
  }
  await db(scoreTable).where({ user_id: 1 }).update({ dropped: true });
  equal(await (await read(204)).text(), "");
});

test("ISC-172: rank-drop records the exclusion on just that score, without erasing it", async () => {
  await withRankDatabase("rank-drop", (db, run) => {
    db.exec(
      "INSERT INTO gutentype_score VALUES (1, 100, 300, 30, 123, 0), (2, 200, 400, 40, 456, 0)",
    );
    throws(() => run("1x"));
    throws(() => run("1", "2"));
    throws(() => run("3"));
    match(run("1"), /removed/i);
    deepEqual(
      db
        .prepare(
          "SELECT user_id, score, best, dropped FROM gutentype_score ORDER BY user_id",
        )
        .all()
        .map((r) => ({ ...r })),
      [
        { user_id: 1, score: 100, best: 300, dropped: 1 },
        { user_id: 2, score: 200, best: 400, dropped: 0 },
      ],
    );
  });
});
