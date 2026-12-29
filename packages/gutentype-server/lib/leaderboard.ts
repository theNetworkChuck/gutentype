import { type Middleware } from "@fastr/core";
import { type User } from "@keybr/database";

/** Stub for 4e (ISC-164, ISC-166): no named scores or neighbours yet. */
export const getLeaderboard: Middleware<{ readonly user: User | null }> = (
  ctx,
) => {
  ctx.response.body = { top: [], around: [], you: null };
};
