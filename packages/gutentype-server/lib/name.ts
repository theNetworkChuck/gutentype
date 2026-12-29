import { type Middleware } from "@fastr/core";
import { type JsonBodyState } from "@fastr/middleware-body";
import { type User } from "@keybr/database";

type Account = { readonly user: User };

/**
 * Stub for 4e (ISC-165, ISC-166). Check length, characters, availability
 * and blocked words before saving. For each refusal write 400 and {reason}
 * directly with a plain sentence. Throwing an application error wraps the body.
 */
export const putName: Middleware<
  Account & JsonBodyState<{ name?: unknown } | null>
> = (ctx) => {
  const name = ctx.state.body?.name;
  if (typeof name !== "string") {
    ctx.response.status = 400;
    ctx.response.body = { reason: "Enter a display name." };
    return;
  }
  ctx.response.body = { name };
};

/** Stub for 4e (ISC-164): remove the listing without changing the rank. */
export const deleteName: Middleware<Account> = (ctx) => {
  ctx.response.body = { name: null };
};
