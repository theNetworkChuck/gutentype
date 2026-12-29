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

/**
 * Stub for 4d (ISC-167, ISC-172). Skip entries with the wrong verse text,
 * typing faster than the bounds or overlapping times. Store the rest and
 * answer 204 so the browser marks the whole batch sent, skips included.
 * After the account checks, reserve 4xx for malformed or oversized batches.
 */
export const putKeys: Middleware<Account & JsonBodyState<unknown>> = (ctx) => {
  ctx.response.status = 204;
};
