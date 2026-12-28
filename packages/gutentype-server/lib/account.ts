import { type Context } from "@fastr/core";
import { accountHeader, signedOutCookie } from "@gutentype/content";
import { type User } from "@keybr/database";

export { accountHeader, signedOutCookie };

/**
 * Whether the request names the account whose session it carries. When it names another one, or none, the answer is
 * 409 and the caller must do nothing: the page was loaded before someone else signed in, in another tab. Answered here,
 * not thrown, so that nothing about it is logged.
 */
export function namesItsAccount(ctx: Context, user: User): boolean {
  if (ctx.request.headers.get(accountHeader) === user.toDetails().id) {
    return true;
  }
  ctx.response.status = 409;
  ctx.response.headers.set("Cache-Control", "no-store");
  ctx.response.body = {
    error: { message: "Another account is signed in now" },
  };
  return false;
}
