import { type Middleware } from "@fastr/core";
import { type JsonBodyState } from "@fastr/middleware-body";
import { type User } from "@keybr/database";

type Account = { readonly user: User };

/** Stub for 4e (ISC-165, ISC-166): check and save only a name the person entered. */
export const putName: Middleware<Account & JsonBodyState<unknown>> = (ctx) => {
  ctx.response.status = 204;
};

/** Stub for 4e (ISC-164): remove the listing without changing the rank. */
export const deleteName: Middleware<Account> = (ctx) => {
  ctx.response.status = 204;
};
