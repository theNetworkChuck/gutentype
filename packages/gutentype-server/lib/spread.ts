import { type Middleware } from "@fastr/core";

/** Stub for 4e (ISC-179). Below 20 ranked accounts, send 204 with no body to parse. */
export const getSpread: Middleware = (ctx) => {
  ctx.response.status = 204;
};
