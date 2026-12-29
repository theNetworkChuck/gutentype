import { deepStrictEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import { Application } from "@fastr/core";
import { spreadRank } from "@gutentype/challenge/lib/score/use-score.ts";
import { spreadMinimum, spreadPath } from "@gutentype/engine";
import { User } from "@keybr/database";
import { Model } from "objection";
import { kMain, startApp, TestContext } from "./server-harness.ts";

const context = new TestContext();

// Deliberately unordered, with ties for first, last and intermediate places.
const bests = [
  300, 450, 720, 500, 100, 400, 500, 450, 721, 800, 450, 450, 720, 501, 500,
  300, 100, 500, 800, 350,
];

async function seed(scores: readonly number[]) {
  for (const [index, best] of scores.entries()) {
    const user = await User.query().insert({
      email: `reader-${index}@example.com`,
      name: `Reader ${index}`,
    });
    await Model.knex()("gutentype_score").insert({
      user_id: user.id,
      score: best - 1,
      best,
      keyboard_verses: 25,
      updated_at: Date.UTC(2027, 0, 1),
    });
  }
}

test("ISC-179: the local place equals one plus the server database count strictly above it", async () => {
  await seed(bests);
  const table = () => Model.knex()("gutentype_score");
  const bands = await table()
    .select("best as score")
    .count("* as count")
    .groupBy("best");
  const spread = {
    ranked: bests.length,
    bands: bands
      .map((row) => ({ score: Number(row.score), count: Number(row.count) }))
      .reverse(),
  };
  equal(spread.ranked, spreadMinimum);
  for (const score of new Set(bests.flatMap((n) => [n - 1, n, n + 1]))) {
    const higher = await table()
      .where("best", ">", score)
      .count("* as n")
      .first();
    deepStrictEqual(spreadRank(score, spread), {
      kind: "spread",
      place: 1 + Number(higher!.n),
      ranked: bests.length,
    });
  }
});

test("ISC-179: no estimate or public response body below twenty ranked people", async () => {
  const ranked = spreadMinimum - 1;
  await seed(bests.slice(0, ranked));
  const response = await startApp(context.get(Application, kMain))
    .GET(spreadPath)
    .send();
  equal(response.status, 204);
  equal(await response.body.text(), "");
  equal(spreadRank(500, null), null);
  equal(
    spreadRank(500, { ranked, bands: [{ score: 501, count: ranked }] }),
    null,
  );
});

test("ISC-179: malformed counts cannot turn an unknown rank into first place", () => {
  for (const count of [0, -1, 20.5, 19, 21]) {
    equal(
      spreadRank(500, { ranked: 20, bands: [{ score: 501, count }] }),
      null,
    );
  }
});
