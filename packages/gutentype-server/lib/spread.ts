import { type Middleware } from "@fastr/core";
import {
  spreadMinimum,
  type SpreadResponse,
} from "@gutentype/engine/lib/wire.ts";
import { rankedScores } from "./rank.ts";

/** One band per integer best, so a browser can count strictly higher scores locally. */
export const getSpread: Middleware = async (ctx) => {
  const rows = await rankedScores()
    .select("best")
    .count<{ best: number; count: number | string }[]>({ count: "*" })
    .groupBy("best")
    .orderBy("best", "desc");
  const bands = rows.map(({ best, count }) => ({
    score: Number(best),
    count: Number(count),
  }));
  const ranked = bands.reduce((n, band) => n + band.count, 0);
  if (ranked < spreadMinimum) {
    ctx.response.status = 204;
    return;
  }
  ctx.response.body = { ranked, bands } satisfies SpreadResponse;
};
