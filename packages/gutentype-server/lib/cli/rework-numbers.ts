/*
 * ISC-196: works the speed and accuracy of every stored Read record out again from its keys, with a stop counted as 5
 * seconds, and then every account's score and best. Run it once, when the release with the stop rule is serving.
 *
 *   node --import @keybr/tsl packages/gutentype-server/lib/cli/rework-numbers.ts
 *   Add --as-typed only for rollback, after stopping the server: the numbers an earlier release would have.
 *
 * The keys themselves are only read. It can run while the server does, and running it again changes nothing. A record
 * faster than a person can type, once its pause no longer hides it, stays stored and is left out of the rank.
 */
import {
  expandKeys,
  plausiblePace,
  replay,
  replayAsTyped,
} from "@gutentype/engine";
import { Env, makeKnex } from "@keybr/config";
import { type Knex } from "knex";
import { initDatabase, keystrokesTable } from "../schema.ts";
import { reserveWriter, saveScore } from "../score.ts";

export type Reworked = {
  readonly records: number;
  /** Records whose numbers were not the ones worked out now. */
  readonly changed: number;
  /** Records over the limit on pace: still stored, and in no rank. */
  readonly refused: number;
  readonly accounts: number;
};

const batchSize = 200;

/** What one read of the table gives. A database can answer with a number as text. */
type Row = {
  readonly finished_at: number | string;
  readonly speed: number | string;
  readonly accuracy: number | string;
  readonly keys: string;
};

export async function reworkNumbers(
  db: Knex,
  { asTyped = false }: { readonly asTyped?: boolean } = {},
): Promise<Reworked> {
  const users: number[] = await db(keystrokesTable)
    .distinct("user_id")
    .orderBy("user_id")
    .pluck("user_id");
  const total = { records: 0, changed: 0, refused: 0, accounts: 0 };
  for (const userId of users) {
    // Small batches, so an upload never waits long for its turn to write.
    for (let after = -1; ;) {
      const rows: Row[] = await db(keystrokesTable)
        .where({ user_id: userId })
        .where("finished_at", ">", after)
        .orderBy("finished_at")
        .limit(batchSize)
        .select("finished_at", "speed", "accuracy", "keys");
      if (rows.length === 0) break;
      const updates: Pick<Row, "finished_at" | "speed" | "accuracy">[] = [];
      for (const row of rows) {
        const record = { keys: expandKeys(JSON.parse(row.keys)) };
        const { speed, accuracy } = (asTyped ? replayAsTyped : replay)(record);
        total.records++;
        if (!asTyped && !plausiblePace(record)) total.refused++;
        if (Number(row.speed) !== speed || Number(row.accuracy) !== accuracy)
          updates.push({ finished_at: row.finished_at, speed, accuracy });
      }
      if (updates.length > 0) {
        await db.transaction(async (trx) => {
          for (const { finished_at, speed, accuracy } of updates) {
            await trx(keystrokesTable)
              .where({ user_id: userId, finished_at })
              .update({ speed, accuracy });
          }
        });
        total.changed += updates.length;
      }
      after = Number(rows.at(-1)!.finished_at);
    }
    // From the first verse on: a best made by a number that no longer stands must go too.
    await db.transaction(async (trx) => {
      await reserveWriter(trx, userId);
      // The account can have been deleted since the list was read.
      if ((await trx("user").where({ id: userId }).first("id")) == null) return;
      await saveScore(trx, userId, null);
      total.accounts++;
    });
  }
  return total;
}

if (import.meta.main) {
  const asTyped = process.argv.length === 3 && process.argv[2] === "--as-typed";
  if (!asTyped && process.argv.length !== 2) {
    throw new Error("usage: rework-numbers.ts [--as-typed]");
  }
  Env.probeFilesSync();
  const db = makeKnex();
  try {
    await initDatabase(db);
    const { records, changed, refused, accounts } = await reworkNumbers(db, {
      asTyped,
    });
    console.log(`Records read: ${records}. Numbers changed: ${changed}.`);
    console.log(`Accounts scored again: ${accounts}.`);
    console.log(
      asTyped
        ? "Every number is on the times as typed, as the earlier release has it."
        : `Too fast once a stop counts as 5 seconds: ${refused}. ` +
            "They stay stored and are left out of the rank.",
    );
  } catch (err) {
    // A database error can include the whole query with its arguments, so only its kind is printed.
    const { code, name } = err as { code?: unknown; name?: unknown };
    console.error(
      `Stopped before the end (${String(code ?? name)}). No keys were changed. It is safe to run again.`,
    );
    process.exitCode = 1;
  } finally {
    await db.destroy();
  }
}
