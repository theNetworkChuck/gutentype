import { type Context, type Middleware, type Next } from "@fastr/core";
import { NotFoundError } from "@fastr/errors";
import { flaggedRoutes } from "@gutentype/content";
import { Logger } from "@keybr/logger";
import { View } from "@keybr/pages-server";
import { staticTheme, ThemeContext, ThemePrefs } from "@keybr/themes";
import { createElement } from "react";
import { ErrorPage } from "./ErrorPage.tsx";
import { ensureDatabase } from "./schema.ts";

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

/*
 * Each piece of a header's value between commas or between semicolons; a quoted string may hold either. One that is never
 * closed goes on to the end, so that nothing is ever read twice: the caller writes this text.
 */
const listItems = /(?:[^,"]|"(?:[^"\\]|\\.?)*(?:"|$))+/g;
const parameters = /(?:[^;"]|"(?:[^"\\]|\\.?)*(?:"|$))+/g;

/** Whether the caller names `text/html` as something it takes: `text/html;q=0` says that it does not. */
function acceptsHtml(ctx: Context): boolean {
  const accept = ctx.request.headers.get("accept") ?? "";
  const html = (accept.match(listItems) ?? [])
    .map((range) => {
      const [type = "", ...params] = (range.match(parameters) ?? []).map(
        (piece) => piece.trim().toLowerCase(),
      );
      const isWeight = (param: string) => /^q\s*=/.test(param);
      return {
        type,
        // A kind of HTML of its own, such as `text/html;level=1`: what it says is not said of ours.
        special: params.some((param) => !isWeight(param)),
        refused: params.some((param) => /^q\s*=\s*0(\.0*)?$/.test(param)),
      };
    })
    .filter(({ type }) => type === "text/html");
  const plain = html.filter(({ special }) => !special);
  return (plain.length > 0 ? plain : html).some(({ refused }) => !refused);
}

/**
 * Runs before Keybr's routes: switched-off routes answer 404 (multiplayer and highscores by env flag, default off;
 * Keybr's legal pages always), and the Gutentype tables and sqlite pragmas are in place before the first request.
 */
export function gutentypeGate(): Middleware<any> {
  return async (ctx: Context, next: Next): Promise<void> => {
    try {
      if (isSwitchedOff(ctx.request.path)) {
        throw new NotFoundError();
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
    } catch (err: any) {
      if (err != null && typeof err === "object" && !("theme" in err)) {
        err.theme = readThemePrefs(ctx);
      }
      ctx.response.headers.set("Cache-Control", "private, no-store");
      throw err;
    }
  };
}
