import { Model } from "objection";
import { scoreTable } from "./schema.ts";

// Only the agreed Read sync produces a best. A public name is optional.
export function rankedScores() {
  return Model.knex()(scoreTable)
    .where({ dropped: false })
    .whereNotNull("best");
}

/** Count strictly higher bests, so ties share a place and leave a gap (ISC-162). */
export async function rankFor(userId: number): Promise<{
  readonly place: number | null;
  readonly ranked: number;
}> {
  const best = rankedScores().select("best").where({ user_id: userId });
  // One snapshot, using the (dropped, best) index for both counts.
  const [row] = await Model.knex().select({
    best,
    higher: rankedScores().where("best", ">", best).count("*"),
    ranked: rankedScores().count("*"),
  });
  return {
    place: row.best == null ? null : 1 + Number(row.higher),
    ranked: Number(row.ranked),
  };
}
