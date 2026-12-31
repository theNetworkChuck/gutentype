import { type Context, type Middleware, type Next } from "@fastr/core";
import { NotFoundError } from "@fastr/errors";
import { type SessionOptions } from "@fastr/middleware-session";
import { flaggedRoutes } from "@gutentype/content";
import { DataDir } from "@keybr/config";
import { type User } from "@keybr/database";
import { Logger } from "@keybr/logger";
import { View } from "@keybr/pages-server";
import { staticTheme, ThemeContext, ThemePrefs } from "@keybr/themes";
import { createElement } from "react";
import { accountHeader, namesItsAccount } from "./account.ts";
import { ErrorPage } from "./ErrorPage.tsx";
import { ensureDatabase } from "./schema.ts";
import { skipSameSaves } from "./session-save.ts";
import { sweepSessionsDaily } from "./sweep.ts";

/** Keybr's keybr.com privacy policy and terms of service: Gutentype's `/privacy` replaces them, always. */
export const alwaysOffRoutes: readonly RegExp[] = [
  /^(\/[a-z]{2}(-[a-z]+)?)?\/privacy-policy$/i,
  /^(\/[a-z]{2}(-[a-z]+)?)?\/terms-of-service$/i,
];

/** A flag is on when it is set to anything but empty, `0` or `false`. Read per request, so a restart is not needed. */
export function flagOn(
  name: string,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const value = (env[name] ?? "").trim().toLowerCase();
  return value !== "" && value !== "0" && value !== "false";
}

/** Whether a path is switched off right now (ISC-50). */
export function isSwitchedOff(
  path: string,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (alwaysOffRoutes.some((re) => re.test(path))) {
    return true;
  }
  for (const [flag, patterns] of Object.entries(flaggedRoutes)) {
    if (!flagOn(flag, env) && patterns.some((re) => re.test(path))) {
      return true;
    }
  }
  return false;
}

function readThemePrefs(ctx: Context): ThemePrefs {
  let cookie = ctx.cookies.get(ThemePrefs.cookieKey) || null;
  if (cookie) {
    try {
      cookie = decodeURIComponent(cookie);
    } catch {
      cookie = null;
    }
  }
  return ThemePrefs.deserialize(cookie);
}

/** A string in quotes, which may hold commas; one that is never closed goes on to the end. */
const quoted = /"(?:\\.?|[^"\\])*(?:"|$)/g;
/** Plain `text/html`, with no weight or with one above 0: up to 1, with three decimals at most (RFC 9110, 12.4.2). */
const plainHtml =
  /^\s*text\/html\s*(;\s*q\s*=\s*(0\.(?!0+\s*$)\d{1,3}|1(\.0{0,3})?)\s*)?$/i;

/** Whether the caller names the page we have as something it takes. */
function acceptsHtml(ctx: Context): boolean {
  const accept = ctx.request.headers.get("accept") ?? "";
  return accept
    .replace(quoted, '""')
    .split(",")
    .some((range) => plainHtml.test(range));
}

/**
 * The page an emailed sign-in link opens, and its error page, hold the sign-in token in their address. Cloudflare adds
 * its analytics script to the pages it serves, and that script reports the address of the page it is on. So these pages
 * run no script at all, ask to be passed on unchanged, and never name their address to the next page, whose script would
 * report it. `no-referrer` would break the sign-in button (confirm.tsx).
 */
function keepSignInLinkPrivate(ctx: Context): void {
  if (ctx.request.path.startsWith("/login/")) {
    ctx.response.headers.set("Cache-Control", "no-store, no-transform");
    ctx.response.headers.set("Content-Security-Policy", "script-src 'none'");
    ctx.response.headers.set("Referrer-Policy", "strict-origin");
  }
}

/**
 * Whether a settings write names another account than the one signed in, which is then answered with 409 (ISC-205). The
 * route is Keybr's own, and takes a write that names no account: every page of ours names its own.
 */
function isForAnotherAccount(ctx: Context): boolean {
  const { method, path, headers } = ctx.request;
  if (path !== "/_/sync/settings" || method === "GET" || method === "HEAD") {
    return false;
  }
  const { user } = ctx.state as { readonly user?: User | null };
  return (
    user != null &&
    headers.get(accountHeader) != null &&
    !namesItsAccount(ctx, user)
  );
}

/**
 * Runs before Keybr's routes: switched-off routes answer 404 (multiplayer and highscores by env flag, default off;
 * Keybr's legal pages always), and the Gutentype tables and sqlite pragmas are in place before the first request. That
 * request also starts the daily sweep of expired session files.
 */
export function gutentypeGate(): Middleware<any> {
  return async (ctx: Context, next: Next): Promise<void> => {
    sweepSessionsDaily(ctx.container.get(DataDir).dataPath("sessions"));
    skipSameSaves(ctx.container.get<SessionOptions>("sessionOptions"));
    try {
      if (isSwitchedOff(ctx.request.path)) {
        throw new NotFoundError();
      }
      if (isForAnotherAccount(ctx)) {
        return;
      }
      try {
        await ensureDatabase();
      } catch (err: any) {
        Logger.warn(
          "Gutentype tables not ready: %s",
          String(err?.message ?? err),
        );
      }
      await next();
      if (
        ctx.state.router == null &&
        ctx.response.body == null &&
        !ctx.response.res.headersSent &&
        (ctx.request.method === "GET" || ctx.request.method === "HEAD") &&
        acceptsHtml(ctx)
      ) {
        const theme = readThemePrefs(ctx);
        const view = ctx.container.get(View);
        ctx.response.status = 404;
        ctx.response.type = "text/html";
        ctx.response.headers.set("Cache-Control", "private, no-store");
        ctx.response.body =
          ctx.request.method === "HEAD"
            ? ""
            : view.renderPage(
                createElement(
                  ThemeContext.Provider,
                  { value: staticTheme(theme) },
                  createElement(ErrorPage, {
                    error: {
                      status: 404,
                      message: "Not Found",
                      expose: true,
                      theme,
                    },
                  }),
                ),
              );
      }
      keepSignInLinkPrivate(ctx);
    } catch (err: any) {
      if (err != null && typeof err === "object" && !("theme" in err)) {
        err.theme = readThemePrefs(ctx);
      }
      ctx.response.headers.set("Cache-Control", "private, no-store");
      keepSignInLinkPrivate(ctx);
      throw err;
    }
  };
}
