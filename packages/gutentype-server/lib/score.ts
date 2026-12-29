import { type Middleware } from "@fastr/core";
import { type User } from "@keybr/database";
import { rankFor } from "./rank.ts";

/** Stub for 4d (ISC-172): the account has not yet typed enough verses for a score. */
export const getScore: Middleware<{ readonly user: User }> = async (ctx) => {
  const rank = await rankFor(ctx.state.user.id!);
  ctx.response.body = { score: null, best: null, ...rank };
};
