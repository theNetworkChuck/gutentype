/*
 * ISC-134, second half: the step that removes the day records when the release that added them is gone back from is
 * written beside the deploy files, and the command in it does that and no more.
 */
import { deepEqual, equal, ok } from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

test("the written step removes the day records and nothing else", async () => {
  const notes = await readFile(
    new URL("../../gutentype-deploy/GOING-BACK.md", import.meta.url),
    "utf8",
  );
  const code = /node -e '([^']+)'/.exec(notes)?.[1];
  ok(code != null);
  const dir = await mkdtemp(join(tmpdir(), "gutentype-"));
  try {
    const file = join(dir, "database.sqlite");
    const database = new DatabaseSync(file);
    database.exec(
      "CREATE TABLE user (id INTEGER); CREATE TABLE gutentype_day (user_id INTEGER); INSERT INTO user VALUES (1); INSERT INTO gutentype_day VALUES (1)",
    );
    // Twice: when it is gone already nothing happens.
    for (let i = 0; i < 2; i++) {
      execFileSync(process.execPath, ["-e", code], {
        env: { ...process.env, DATABASE_FILENAME: file },
      });
    }
    deepEqual(
      database
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .all()
        .map(({ name }) => name),
      ["user"],
    );
    equal(database.prepare("SELECT * FROM user").all().length, 1);
    database.close();
  } finally {
    await rm(dir, { recursive: true });
  }
});
