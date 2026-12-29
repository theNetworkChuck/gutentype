import { type Middleware } from "@fastr/core";
import {
  leaderboardLimit,
  type LeaderboardResponse,
  type LeaderboardRow,
} from "@gutentype/engine/lib/wire.ts";
import { type User } from "@keybr/database";
import { Model } from "objection";
import { rankedScores } from "./rank.ts";
import { nameTable } from "./schema.ts";

export const getLeaderboard: Middleware<{
  readonly user: User | null;
}> = async (ctx) => {
  const viewer = ctx.state.user?.id;
  const db = Model.knex();
  // Rank everyone before joining names. Break ties by name only for choosing neighbours.
  const ranked = rankedScores()
    .select("user_id", "best")
    .rank("place", { column: "best", order: "desc" });
  const listed = db
    .from(ranked.as("r"))
    .join(`${nameTable} as n`, "n.user_id", "r.user_id")
    .select("r.user_id", "n.name", "r.best", "r.place")
    .rowNumber("ordinal", function () {
      this.orderBy("r.best", "desc").orderBy("n.name_lower", "asc");
    });

  // Fetch both slices in one snapshot, at most limit + 3 rows even for a distant viewer.
  const query = db
    .with("listed", listed)
    .from("listed")
    .where("ordinal", "<=", leaderboardLimit)
    .orderBy("ordinal");
  if (viewer != null) {
    query.orWhereRaw(
      "(select ordinal from listed where user_id = ?) between ordinal - 1 and ordinal + 1",
      [viewer],
    );
  }
  const rows = await query;
  const index = rows.findIndex((row) => row.user_id === viewer);
  const scores = rows.map(({ name, best, place }): LeaderboardRow => ({
    name,
    score: Number(best),
    place: Number(place),
  }));
  ctx.response.body = {
    top: scores.slice(0, leaderboardLimit),
    around: index < 0 ? [] : scores.slice(Math.max(0, index - 1), index + 2),
    you: scores[index]?.name ?? null,
  } satisfies LeaderboardResponse;
};
