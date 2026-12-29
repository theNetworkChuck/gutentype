import { type Middleware } from "@fastr/core";
import { type User } from "@keybr/database";
import { rankFor } from "./rank.ts";

/**
 * Stub for 4d (ISC-172). Read the listed name from gutentype_name.
 * This account has no keyboard verses, score or name yet.
 */
export const getScore: Middleware<{ readonly user: User }> = async (ctx) => {
  const rank = await rankFor(ctx.state.user.id!);
  ctx.response.body = {
    score: null,
    best: null,
    keyboardVerses: 0,
    name: null,
    ...rank,
  };
};
