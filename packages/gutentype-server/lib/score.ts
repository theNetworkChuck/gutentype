import { type Middleware } from "@fastr/core";
import { ForbiddenError } from "@fastr/errors";
import {
  fastestSpeed,
  measure,
  scoreMinimum,
  type ScoreResponse,
  type ScoreRow,
  scoreWindow,
} from "@gutentype/engine";
import { type User } from "@keybr/database";
import { type Knex } from "knex";
import { Model } from "objection";
import { rankFor } from "./rank.ts";
import {
  ensureDatabase,
  isSqlite,
  keystrokesTable,
  nameTable,
  scoreTable,
} from "./schema.ts";

/**
 * Reserve the writer before reading what a write depends on, as in the sign-in limits.
 * A second device must see the first one's finishes and updated score.
 */
export async function reserveWriter(
  trx: Knex.Transaction,
  userId: number,
): Promise<void> {
  if (isSqlite(trx)) {
    await trx.raw("UPDATE ?? SET touch = touch WHERE 0", [keystrokesTable]);
  } else {
    await trx("user").where({ id: userId }).forUpdate().first("id");
  }
}

/**
 * An append only needs the preceding window. An older upload can change even
 * a previous best, so start over in that case. Only read server-replayed stats.
 * An upload over the limit on pace is refused, but a verse stored before a stop counted as 5 seconds
 * can be over it once its numbers are worked out again. It stays stored and is left out here (ISC-196).
 */
export async function saveScore(
  trx: Knex.Transaction,
  userId: number,
  appended: number | null,
): Promise<void> {
  const previous =
    appended == null
      ? null
      : await trx(scoreTable)
          .where({ user_id: userId })
          .first("best", "keyboard_verses");
  const history = trx(keystrokesTable)
    .where({ user_id: userId, touch: false })
    .where("speed", "<=", fastestSpeed)
    .select("finished_at", "speed", "accuracy")
    .orderBy("finished_at", "desc");
  const tail = previous == null ? null : appended;
  if (tail === 0) return;
  if (tail != null) history.limit(scoreWindow - 1 + tail);
  const rows: ScoreRow[] = (await history).reverse().map((row) => ({
    finishedAt: Number(row.finished_at),
    touch: false,
    speed: Number(row.speed),
    accuracy: Number(row.accuracy),
  }));
  let best: number | null = previous?.best ?? null;
  let score: number | null = null;
  const added = tail ?? rows.length;
  // Each finish can set a record, including those in the middle of a batch.
  for (
    let end = Math.max(scoreMinimum, rows.length - added + 1);
    end <= rows.length;
    end++
  ) {
    score = measure(rows.slice(Math.max(0, end - scoreWindow), end)).score;
    if (best == null || score > best) best = score;
  }
  const values = {
    score,
    best,
    keyboard_verses: Number(previous?.keyboard_verses ?? 0) + added,
    updated_at: Date.now(),
  };
  // Only the ranking command can change dropped.
  await trx(scoreTable)
    .insert({ user_id: userId, ...values })
    .onConflict("user_id")
    .merge(values);
}

export const getScore: Middleware<{ readonly user: User }> = async (ctx) => {
  const userId = ctx.state.user.id!;
  const db = Model.knex();
  await ensureDatabase(db);
  const row = await db("user")
    .leftJoin(scoreTable, "user.id", `${scoreTable}.user_id`)
    .leftJoin(nameTable, "user.id", `${nameTable}.user_id`)
    .where("user.id", userId)
    .first("score", "best", "keyboard_verses", `${nameTable}.name`);
  if (row == null) throw new ForbiddenError();
  ctx.response.body = {
    score: row.score ?? null,
    best: row.best ?? null,
    keyboardVerses: Number(row.keyboard_verses ?? 0),
    name: row.name ?? null,
    ...(await rankFor(userId)),
  } satisfies ScoreResponse;
};
