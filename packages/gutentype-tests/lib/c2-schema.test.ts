import { deepEqual, equal, rejects, throws } from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { purgeUser } from "@gutentype/server";
import { DataDir } from "@keybr/config";
import { Model } from "objection";
import { findUser, TestContext } from "./server-harness.ts";

const context = new TestContext();
const now = Date.UTC(2027, 0, 1);

// A storage fixture only. The engine owns the compact encoding and replay.
const typing = {
  pack: "bsb",
  book: "john",
  chapter: 1,
  verse: 1,
  finished_at: now,
  touch: false,
  speed: 277.25,
  accuracy: 0.96,
  keys: "compact",
};

test("ISC-167: typing a verse again adds a row, retrying the same finish cannot", async () => {
  const db = Model.knex();
  const user_id = (await findUser("user1@keybr.com")).id!;
  const first = { user_id, ...typing };
  await db("gutentype_keystrokes").insert(first);
  await db("gutentype_keystrokes").insert({
    ...first,
    finished_at: now + 60_000,
    touch: true,
  });
  await rejects(db("gutentype_keystrokes").insert(first), /unique/i);
  const rows = await db("gutentype_keystrokes").orderBy("finished_at");
  deepEqual(
    rows.map((row) => ({ ...row })),
    [
      { ...first, touch: 0 },
      { ...first, finished_at: now + 60_000, touch: 1 },
    ],
  );
});

test("ISC-165, ISC-168: names are unique when lowered and deletion leaves only the other account and anonymous removals", async () => {
  const db = Model.knex();
  const a = await findUser("user1@keybr.com");
  const b = await findUser("user2@keybr.com");
  const name = { name: "Paper Boat", name_lower: "paper boat" };
  await db("gutentype_name").insert({ user_id: a.id, ...name });
  await rejects(
    db("gutentype_name").insert({
      user_id: b.id,
      ...name,
      name: "PAPER BOAT",
    }),
    /unique/i,
  );
  await db("gutentype_name").insert({
    user_id: b.id,
    name: "Reed",
    name_lower: "reed",
  });
  for (const user_id of [a.id, b.id]) {
    await db("gutentype_keystrokes").insert({ user_id, ...typing });
    await db("gutentype_score").insert({
      user_id,
      score: 311,
      best: 513,
      keyboard_verses: 25,
      updated_at: now,
      dropped: user_id === a.id,
    });
  }
  const removal = { name: "Former", removed_at: now };
  await db("gutentype_name_removed").insert(removal);
  await purgeUser(context.get(DataDir), a);
  for (const table of [
    "gutentype_keystrokes",
    "gutentype_score",
    "gutentype_name",
  ]) {
    deepEqual(await db(table).pluck("user_id"), [b.id], table);
  }
  const removals = await db("gutentype_name_removed").select();
  deepEqual(
    removals.map((row) => ({ ...row })),
    [removal],
  );
});

test("ISC-168: initdb --drop-engine is repeatable, preserves prior data and allows a clean upgrade", async () => {
  const dir = await mkdtemp(join(tmpdir(), "gutentype-c2-"));
  const filename = join(dir, "database.sqlite");
  const cli = fileURLToPath(
    new URL("../../gutentype-server/lib/cli/initdb.ts", import.meta.url),
  );
  const init = (...args: string[]) =>
    execFileSync(process.execPath, ["--import", "@keybr/tsl", cli, ...args], {
      env: {
        DATABASE_CLIENT: "sqlite",
        DATABASE_FILENAME: filename,
      },
      stdio: "pipe",
    });
  const db = new DatabaseSync(filename);
  const tables = () =>
    db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name",
      )
      .all()
      .map((row) => String(row.name));
  const engine = [
    "gutentype_keystrokes",
    "gutentype_name",
    "gutentype_name_removed",
    "gutentype_score",
  ];
  try {
    init();
    const before = tables();
    deepEqual(
      before.filter((table) => engine.includes(table)),
      engine,
    );
    db.exec("INSERT INTO gutentype_day VALUES (1, '2027-01-01', 30, 30, 1)");
    db.exec("INSERT INTO gutentype_name_removed VALUES ('Former', 123)");
    throws(() => init("--drop-engine", "--typo"));
    init();
    equal(
      db.prepare("SELECT name FROM gutentype_name_removed").get()?.name,
      "Former",
    );
    init("--drop-engine");
    init("--drop-engine");
    deepEqual(
      tables(),
      before.filter((table) => !engine.includes(table)),
    );
    equal(db.prepare("SELECT minutes FROM gutentype_day").get()?.minutes, 30);
    init();
    deepEqual(tables(), before);
    equal(
      db.prepare("SELECT count(*) AS n FROM gutentype_name_removed").get()?.n,
      0,
    );
  } finally {
    db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
