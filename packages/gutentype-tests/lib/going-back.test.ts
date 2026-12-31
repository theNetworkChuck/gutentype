/*
 * ISC-168, ISC-196 and ISC-134. Exercise the commands from the rollback guide on scratch databases.
 */
import { deepEqual, equal, match, ok, throws } from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { loadBook, Pack } from "@gutentype/content";
import {
  compactVerse,
  createKeysStore,
  eraseKeys,
  keysAgreement,
  makeTypist,
  openKeys,
  scoreMinimum,
  settleKeys,
  syncKeys,
} from "@gutentype/engine";
import {
  initDatabase,
  loadDays,
  loadReadProgress,
  saveDays,
  saveReadProgress,
} from "@gutentype/server";
import { loadKeys, saveKeys } from "@gutentype/server/lib/keys.ts";
import { rankFor } from "@gutentype/server/lib/rank.ts";
import { makeKnex } from "@keybr/config";
import { IDBFactory } from "fake-indexeddb";

const day = { date: "2027-01-01", minutes: 31, goal: 30, met: true };
const notes = await readFile(
  new URL("../../gutentype-deploy/GOING-BACK.md", import.meta.url),
  "utf8",
);

test("ISC-168: the operator sees the permanent loss and the recovery limit before the first command", () => {
  const decision = notes.split("```sh")[0].replace(/\s+/g, " ");
  for (const phrase of [
    /harming people/i,
    /fix forward/i,
    /every account's Read keystroke record, current and best scores, rank and listed name/i,
    /for good/i,
    /reading progress and day records/i,
    /marked as sent/i,
    /will not send them again/i,
    /Sign out.*erases/i,
    /only way to recover/i,
    /before.*traffic/i,
  ])
    match(decision, phrase);
});

test("ISC-168: only restoring the copy brings sent typing back after a drop", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "gutentype-rollback-"));
  const filename = join(dir, "database.sqlite");
  const env = { DATABASE_CLIENT: "sqlite", DATABASE_FILENAME: filename };
  const run = (...args: string[]) =>
    execFileSync(process.execPath, args, {
      cwd: new URL("../../../", import.meta.url),
      env,
      stdio: "pipe",
      encoding: "utf8",
    });
  const copy = /node --eval '([^']+)'/.exec(notes)?.[1];
  const drop = /node (--import \S+ \S+ --drop-engine)/.exec(notes)?.[1];
  const restore = /node --input-type=module --eval '([^']+)'/.exec(notes)?.[1];
  const owner = "reader";
  const before = process.env;
  process.env = env;
  let db = makeKnex();
  t.after(async () => {
    keysAgreement.forget(owner);
    await db.destroy();
    process.env = before;
    await rm(dir, { recursive: true, force: true });
  });
  await initDatabase(db);
  const [id] = await db("user").insert({
    name: "Reader",
    email: "reader@example.com",
    created_at: Date.now(),
  });
  await saveDays(id, [day], db);
  await db("gutentype_name").insert({
    user_id: id,
    name: "Reed",
    name_lower: "reed",
  });
  await db("gutentype_name_removed").insert({ name: "Former", removed_at: 1 });

  // Use the real sync, IndexedDB store and SQLite handlers on either side of fetch.
  let uploads = 0;
  t.mock.method(
    globalThis,
    "fetch",
    async (path: string, init: RequestInit) => {
      if (init.method === "PUT") {
        uploads++;
        await saveKeys(id, JSON.parse(String(init.body)), db);
        return new Response(null, { status: 204 });
      }
      const query = new URLSearchParams(path.split("?")[1]);
      const pack = Pack.ALL.get(query.get("pack")!);
      return Response.json(await loadKeys(id, pack, query.get("after"), db));
    },
  );
  const browser = new IDBFactory();
  const store = createKeysStore(browser);
  keysAgreement.give(owner);
  equal(await openKeys({ id: owner }, store), "synced");
  const typist = makeTypist({ seed: 168 });
  const ref = { pack: "bsb", book: "john", chapter: 1, verse: 1 };
  const progress = {
    ...ref,
    speed: 250,
    accuracy: 0.95,
    ts: Date.UTC(2025, 0, 1),
  };
  await saveReadProgress(id, [progress], db);
  const text = (await loadBook(Pack.BSB, ref.book)).chapters[0][0];
  for (let i = 0; i < scoreMinimum; i++)
    store.record(typist.verse(ref, text, Date.UTC(2025, 0, 1) + i * 60_000));
  equal(await syncKeys(owner, store), "synced");
  equal(uploads, 1);
  const saved = await loadKeys(id, Pack.BSB, null, db);
  equal(saved.rows.length, scoreMinimum);
  const scores = await db("gutentype_score").select("score", "best");
  ok(scores[0].score > 0);
  equal((await rankFor(id)).place, 1);
  await db.destroy();

  ok(copy && drop);
  match(run("--eval", copy), /Database copy checked/);
  const remove = () => run(...drop.split(" "));
  match(remove(), /Engine tables removed/);

  // Normal startup recreates empty tables. Even a fresh page sees no reason to upload.
  db = makeKnex();
  await initDatabase(db);
  const reopened = createKeysStore(browser);
  equal(await openKeys({ id: owner }, reopened), "synced");
  equal(reopened.getSnapshot().records.length, scoreMinimum);
  deepEqual(await reopened.unsent(owner), []);
  equal(await settleKeys(owner, reopened), "sent");
  equal(uploads, 1);
  equal(await eraseKeys(owner, reopened), true);
  const after = createKeysStore(browser);
  await after.setOwner(owner);
  deepEqual(after.getSnapshot().records, []);
  deepEqual((await loadKeys(id, Pack.BSB, null, db)).rows, []);
  deepEqual(await db("gutentype_score"), []);
  equal((await rankFor(id)).place, null);
  deepEqual(await db("gutentype_name"), []);
  deepEqual(await loadReadProgress(id, Pack.BSB, db), [progress]);
  deepEqual(await loadDays(id, db), [day]);
  await db.destroy();

  // Rehearse the other choice while the original account is still unchanged.
  remove();
  ok(restore, "missing restore command");
  const recover = () => run("--input-type=module", "--eval", restore);
  match(recover(), /Database restored and checked/);
  db = makeKnex();
  deepEqual(await loadKeys(id, Pack.BSB, null, db), saved);
  deepEqual(await db("gutentype_score").select("score", "best"), scores);
  equal((await rankFor(id)).place, 1);
  deepEqual(await db("gutentype_name").pluck("name"), ["Reed"]);
  deepEqual(await db("gutentype_name_removed").pluck("name"), ["Former"]);
  deepEqual(await loadReadProgress(id, Pack.BSB, db), [progress]);
  deepEqual(await loadDays(id, db), [day]);
  await db.destroy();

  remove();
  const earlier = new DatabaseSync(filename);
  earlier.prepare("DELETE FROM user WHERE id = ?").run(id);
  earlier.close();
  throws(recover, /Accounts changed/);
  const unchanged = new DatabaseSync(filename, { readOnly: true });
  deepEqual(unchanged.prepare("SELECT id FROM user").all(), []);
  unchanged.close();
});

test("ISC-196: the guide's command gives stored numbers back as the version before the stop rule has them", async (t) => {
  const rework = /node (--import \S+ \S+rework-numbers\.ts --as-typed)/.exec(
    notes,
  )?.[1];
  const forward = rework?.replace(" --as-typed", "");
  ok(rework && forward);
  const dir = await mkdtemp(join(tmpdir(), "gutentype-rework-"));
  const env = {
    DATABASE_CLIENT: "sqlite",
    DATABASE_FILENAME: join(dir, "database.sqlite"),
  };
  const before = process.env;
  process.env = env;
  const db = makeKnex();
  process.env = before;
  t.after(async () => {
    await db.destroy();
    await rm(dir, { recursive: true, force: true });
  });
  const run = (command: string) =>
    execFileSync(process.execPath, command.split(" "), {
      cwd: new URL("../../../", import.meta.url),
      env,
      stdio: "pipe",
      encoding: "utf8",
    });
  await initDatabase(db);
  const [id] = await db("user").insert({
    name: "Reader",
    email: "reader@example.com",
    created_at: Date.now(),
  });
  const ref = { pack: "bsb", book: "john", chapter: 1, verse: 1 };
  const text = (await loadBook(Pack.BSB, ref.book)).chapters[0][0];
  const typist = makeTypist({ seed: 196 });
  const typed = Array.from({ length: scoreMinimum }, (_, i) => {
    const row = typist.verse(ref, text, Date.UTC(2025, 0, 1) + i * 3_600_000);
    const keys = row.keys.map((key, k) =>
      k === 9 ? { ...key, ms: 90_000 } : key,
    );
    return compactVerse({ ...row, keys });
  });
  deepEqual(await saveKeys(id, { pack: ref.pack, rows: typed }, db), {
    notKept: [],
  });
  const numbers = async () => ({
    speeds: await db("gutentype_keystrokes")
      .orderBy("finished_at")
      .pluck("speed"),
    score: await db("gutentype_score").first("score", "best"),
  });
  const newer = await numbers();

  match(run(rework), /Every number is on the times as typed/);
  const earlier = await numbers();
  // Characters a minute from the first key to the last, as the version before the rule adds them up.
  deepEqual(
    earlier.speeds,
    typed.map(({ keys: [, times] }) => {
      const time = times.reduce((sum, ms) => sum + ms, 0);
      return (times.length / (time / 1000)) * 60;
    }),
  );
  ok(earlier.score.best < newer.score.best);
  deepEqual((await loadKeys(id, Pack.BSB, null, db)).rows, typed);

  match(run(forward), /left out of the rank/);
  deepEqual(await numbers(), newer);
});

test("going back keeps the day records, but not those of an account deleted there, and going forward finds them so", async () => {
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
