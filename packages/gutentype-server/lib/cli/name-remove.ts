import { type Knex } from "knex";
import { runRankingCommand } from "./rank-drop.ts";

/** Remove the listing and record its spelling together. No account identifier goes in the log. */
export async function removeName(db: Knex, name: string): Promise<boolean> {
  const { nameTable, nameRemovedTable } = await import("../schema.ts");
  const { normalizeName } = await import("../name.ts");
  const match = { name_lower: normalizeName(name).name_lower };
  return db.transaction(async (trx) => {
    const row = await trx(nameTable).where(match).forUpdate().first("name");
    if (!row) return false;
    await trx(nameTable).where(match).delete();
    await trx(nameRemovedTable).insert({
      name: row.name,
      removed_at: Date.now(),
    });
    return true;
  });
}

if (import.meta.main) {
  await runRankingCommand("usage: name-remove.ts <name>", removeName);
}
