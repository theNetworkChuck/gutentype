/*
 * ISC-134, second half: the step for going back from the release that added the day records is written beside the
 * deploy files. It keeps everyone's day records, and an account deleted while the earlier version runs, which does not
 * know the table, takes its own with it.
 */
import { deepEqual, ok } from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { initDatabase, loadDays, saveDays } from "@gutentype/server";
import { makeKnex } from "@keybr/config";

const day = { date: "2027-01-01", minutes: 31, goal: 30, met: true };

test("going back keeps the day records, but not those of an account deleted there, and going forward finds them so", async () => {
  const notes = await readFile(
    new URL("../../gutentype-deploy/GOING-BACK.md", import.meta.url),
    "utf8",
  );
  const code = /node -e '([^']+)'/.exec(notes)?.[1];
  ok(code != null);
  const dir = await mkdtemp(join(tmpdir(), "gutentype-"));
  const before = { ...process.env };
  process.env.DATABASE_CLIENT = "sqlite";
  process.env.DATABASE_FILENAME = join(dir, "database.sqlite");
  const step = () =>
    execFileSync(process.execPath, ["-e", code], { env: process.env });
  const opened: ReturnType<typeof makeKnex>[] = []; // One left open would keep a failed test from ending.
  const open = async () => {
    const knex = makeKnex();
    opened.push(knex);
    await initDatabase(knex);
    return knex;
  };
  try {
    const newer = await open();
    const [stays, leaves, left] = await Promise.all(
      ["stays", "leaves", "left"].map(async (name) => {
        const [id] = await newer("user").insert({
          email: `${name}@example.com`,
          name,
          created_at: Date.now(),
        });
        await saveDays(id, [day], newer);
        return id;
      }),
    );
    await newer("user").where({ id: left }).delete(); // The earlier version ran before the step did.
    step();
    step(); // Twice does no harm.
    deepEqual(await loadDays(left, newer), []);
    deepEqual(await loadDays(leaves, newer), [day]);
    await newer.destroy();

    // The earlier version deletes the user's row and knows of no day records.
    const earlier = new DatabaseSync(process.env.DATABASE_FILENAME);
    earlier.prepare("DELETE FROM user WHERE id = ?").run(leaves);
    earlier.close();

    const again = await open();
    deepEqual(
      (await again("gutentype_day").select("user_id")).map((r) => r.user_id),
      [stays],
    );
    deepEqual(await loadDays(stays, again), [day]);
    // A new account never gets the number of a deleted one.
    const [id] = await again("user").insert({
      email: "leaves@example.com",
      name: "leaves",
      created_at: Date.now(),
    });
    ok(id > Math.max(stays, leaves, left));
  } finally {
    for (const knex of opened) await knex.destroy();
    process.env = before;
    await rm(dir, { recursive: true });
  }
});
