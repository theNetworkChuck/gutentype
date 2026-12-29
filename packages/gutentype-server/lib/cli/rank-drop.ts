import { spawnSync } from "node:child_process";
import { type Knex } from "knex";

/** The server's SQLite driver needs Node. Keep the same config and queries for both admin commands. */
export async function runRankingCommand(
  usage: string,
  change: (db: Knex, argument: string) => Promise<boolean>,
) {
  const [, file, argument] = process.argv;
  if (process.argv.length !== 3 || !argument.trim()) {
    console.error(usage);
    process.exitCode = 1;
    return;
  }
  if (process.versions.bun != null) {
    const result = spawnSync(
      "node",
      ["--import", "@keybr/tsl", file, argument],
      {
        stdio: "inherit",
      },
    );
    process.exitCode = result.status ?? 1;
    return;
  }
  try {
    const { makeKnex } = await import("@keybr/config");
    const db = makeKnex();
    try {
      if (await change(db, argument)) {
        console.log("Removed.");
      } else {
        console.error("No matching entry.");
        process.exitCode = 1;
      }
    } finally {
      await db.destroy();
    }
  } catch {
    // Database errors may include the full query and its arguments.
    console.error("Could not update the ranking.");
    process.exitCode = 1;
  }
}

if (import.meta.main) {
  await runRankingCommand(
    "usage: rank-drop.ts <numeric account id>",
    async (db, id) => {
      if (!/^[1-9][0-9]*$/.test(id) || !Number.isSafeInteger(Number(id))) {
        return false;
      }
      const { scoreTable } = await import("../schema.ts");
      return (
        (await db(scoreTable)
          .where({ user_id: Number(id) })
          .update({ dropped: true })) === 1
      );
    },
  );
}
