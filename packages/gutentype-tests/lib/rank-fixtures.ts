import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { scoreMinimum } from "@gutentype/engine";

export function scoreRow(
  user_id: number,
  best: number | null,
  dropped = false,
) {
  return {
    user_id,
    best,
    score: best,
    keyboard_verses: best == null ? scoreMinimum - 1 : scoreMinimum,
    updated_at: Date.now(),
    dropped,
  };
}

// Run the actual admin entry point against a separate, on-disk SQLite database.
export async function withRankDatabase(
  command: "rank-drop" | "name-remove",
  check: (db: DatabaseSync, run: (...args: string[]) => string) => void,
) {
  const dir = await mkdtemp(join(import.meta.dirname, "../tmp-rank-"));
  const filename = join(dir, "database.sqlite");
  const cli = (name: string) =>
    fileURLToPath(
      new URL(`../../gutentype-server/lib/cli/${name}.ts`, import.meta.url),
    );
  const env = {
    PATH: process.env.PATH,
    DATABASE_CLIENT: "sqlite",
    DATABASE_FILENAME: filename,
  };
  const db = new DatabaseSync(filename);
  try {
    execFileSync(process.execPath, ["--import", "@keybr/tsl", cli("initdb")], {
      env,
      stdio: "pipe",
    });
    check(db, (...args) =>
      execFileSync("bun", [cli(command), ...args], {
        env,
        encoding: "utf8",
        stdio: "pipe",
      }),
    );
  } finally {
    db.close();
    await rm(dir, { recursive: true, force: true });
  }
}
