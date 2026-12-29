import { type Middleware } from "@fastr/core";
import { type JsonBodyState } from "@fastr/middleware-body";
import { type User } from "@keybr/database";
import { parsePackId } from "./read.ts";

type Account = { readonly user: User };

/** Stub for 4d (ISC-167): the last, empty batch for the requested translation. */
export const getKeys: Middleware<Account> = (ctx) => {
  parsePackId(ctx.request.query.get("pack"));
  ctx.response.body = { rows: [], next: null };
};

/** Stub for 4d (ISC-167, ISC-172): validate, replay and store the batch here. */
export const putKeys: Middleware<Account & JsonBodyState<unknown>> = (ctx) => {
  ctx.response.status = 204;
};
