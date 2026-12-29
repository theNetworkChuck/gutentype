import { type Middleware } from "@fastr/core";

/** Stub for 4e (ISC-179): fewer than 20 accounts are ranked, so no distribution is public. */
export const getSpread: Middleware = (ctx) => {
  ctx.response.status = 204;
};
