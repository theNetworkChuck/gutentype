import { type Context, type Middleware } from "@fastr/core";
import { ApplicationError, ForbiddenError, HttpError } from "@fastr/errors";
import { expectJson, type JsonBodyState } from "@fastr/middleware-body";
import { type RouteOptions, type RouterState } from "@fastr/middleware-router";
import {
  populationPath,
  type SignInDoors,
  signInDoorsPath,
} from "@gutentype/content";
import { type User } from "@keybr/database";
import { Logger } from "@keybr/logger";
import { accountHeader, namesItsAccount } from "./account.ts";
import { bumpCounter, lessonPopulation } from "./counter.ts";
import { loadDays, parseDays, saveDays } from "./days.ts";
import { getKeys, putKeys } from "./keys.ts";
import { getLeaderboard } from "./leaderboard.ts";
import { canSendMail, canUseGoogle } from "./mail.ts";
import { deleteName, putName } from "./name.ts";
import {
  loadReadProgress,
  parsePackId,
  parseVerseRows,
  saveReadProgress,
} from "./read.ts";
import { getScore } from "./score.ts";
import { getSpread } from "./spread.ts";

type AuthState = { readonly user: User | null };

function requireUser(ctx: Context<AuthState>): User {
  const { user } = ctx.state;
  if (user == null) {
    throw new ForbiddenError();
  }
  return user;
}

/** `GET /_/gutentype/read?pack=<id>`: the person's rows for one pack (CONTRACTS § 2). 403 without a session. */
const getRead: Middleware<RouterState & AuthState> = async (ctx) => {
  const user = requireUser(ctx);
  const pack = parsePackId(ctx.request.query.get("pack"));
  ctx.response.body = { rows: await loadReadProgress(user.id!, pack) };
  ctx.response.headers.set("Cache-Control", "private, no-cache");
};

/** `PUT /_/gutentype/read` with `{rows}`: merged, newest `ts` wins; 204. */
const putRead: Middleware<RouterState & AuthState & JsonBodyState> = async (
  ctx,
) => {
  const user = requireUser(ctx);
  await saveReadProgress(user.id!, parseVerseRows(ctx.state.body));
  ctx.response.status = 204;
};

/**
 * Runs a query on the day records and answers 503 here when the database fails. Thrown on, the failure would reach
 * Keybr's error handler, which logs it whole: the query with the account id, the date and the minutes in it.
 */
async function daysOr503(
  ctx: Context,
  what: "read" | "saved",
  query: () => Promise<void>,
): Promise<void> {
  try {
    await query();
  } catch (err: any) {
    if (err instanceof ApplicationError || err instanceof HttpError) {
      throw err; // An answer of ours, such as 403 for an account deleted meanwhile.
    }
    Logger.warn("Day records not %s: %s", what, String(err?.code ?? "error"));
    ctx.response.status = 503;
  }
}

/**
 * The day records and the private engine routes belong to the account that opened the page.
 * Refuse a missing session (403) or a stale page (409) before reading the body.
 */
const ownAccount: Middleware<RouterState & AuthState> = async (ctx, next) => {
  ctx.response.headers.set("Cache-Control", "no-store");
  if (namesItsAccount(ctx, requireUser(ctx))) {
    await next();
  }
};

/**
 * The same for the Read rows (ISC-205), except that a request that names no account is taken for the one signed in.
 * Every page of today names its own. A tab still open from a build before that does not, and its rows would be lost if
 * they were refused: nothing in the browser says whose they are.
 */
const readAccount: Middleware<RouterState & AuthState> = async (ctx, next) => {
  if (ctx.request.headers.get(accountHeader) != null) {
    await ownAccount(ctx, next);
  } else {
    requireUser(ctx);
    ctx.response.headers.set("Cache-Control", "no-store");
    await next();
  }
};

/** Keep failed uploads and queries out of the general error log, including request headers. */
const engineReply: Middleware = async (ctx, next) => {
  ctx.response.headers.set("Cache-Control", "no-store");
  try {
    await next();
  } catch (err) {
    if (err instanceof ApplicationError) {
      ctx.response.status = err.status;
      ctx.response.body = err.body;
    } else if (err instanceof HttpError && err.expose) {
      ctx.response.status = err.status;
      ctx.response.body = { error: { message: err.message } };
    } else {
      ctx.response.status = 503;
      ctx.response.body = { error: { message: "Service unavailable" } };
    }
    ctx.response.type = ApplicationError.MIME_TYPE;
  }
};

/** `GET /_/gutentype/days`: the person's day records, oldest first (CONTRACTS § 8). */
const getDays: Middleware<RouterState & AuthState> = async (ctx) => {
  const user = requireUser(ctx);
  await daysOr503(ctx, "read", async () => {
    ctx.response.body = { days: await loadDays(user.id!) };
  });
};

/**
 * `PUT /_/gutentype/days` with `{days}`: merged, and answered with what the account now holds for those dates. 400
 * with nothing stored when one is out of bounds.
 */
const putDays: Middleware<RouterState & AuthState & JsonBodyState> = async (
  ctx,
) => {
  const user = requireUser(ctx);
  const days = parseDays(ctx.state.body);
  await daysOr503(ctx, "saved", async () => {
    ctx.response.body = { days: await saveDays(user.id!, days) };
  });
};

/**
 * `POST /_/count/{name}`: always 204, whatever the name, the body or the database says. Nothing about the request
 * is read beyond the name in the path, and nothing about it is logged.
 */
const count: Middleware<RouterState> = async (ctx) => {
  try {
    await bumpCounter(String(ctx.state.params?.name ?? ""));
  } catch {
    // bumpCounter never throws; this is the second line of the same promise.
  }
  ctx.response.status = 204;
  ctx.response.headers.set("Cache-Control", "no-store");
};

/**
 * `GET /_/gutentype/population`: everyone's Learn lessons of the last 90 days as two histograms (ISC-75), the same
 * for every visitor, so it sets no cookie and caches publicly for ten minutes. A database failure is answered 503
 * here, not thrown, because Keybr's error handler would log the request's headers and address.
 */
const population: Middleware<RouterState> = async (ctx) => {
  try {
    ctx.response.body = await lessonPopulation();
    ctx.response.headers.set("Cache-Control", "public, max-age=600");
  } catch (err: any) {
    Logger.warn("Population not read: %s", String(err?.code ?? "error"));
    ctx.response.status = 503;
    ctx.response.headers.set("Cache-Control", "no-store");
  }
};

/** `GET /_/gutentype/sign-in`: which sign-in options the server supports (ISC-124, ISC-144). */
const signInDoors: Middleware<RouterState> = async (ctx) => {
  ctx.response.body = {
    email: canSendMail(),
    google: canUseGoogle(),
  } satisfies SignInDoors;
  ctx.response.headers.set("Cache-Control", "no-store");
};

const countEmpty: Middleware<RouterState> = async (ctx) => {
  ctx.response.status = 204;
  ctx.response.headers.set("Cache-Control", "no-store");
};

export function apiRoutes(): RouteOptions[] {
  const account = [engineReply, ownAccount as Middleware];
  return [
    {
      path: "/_/gutentype/read",
      method: "GET",
      middleware: [readAccount as any, getRead as any],
    },
    {
      path: "/_/gutentype/read",
      method: "PUT",
      middleware: [
        readAccount as any,
        expectJson("application/json", { maxLength: 4 * 1024 * 1024 }) as any,
        putRead as any,
      ],
    },
    {
      path: "/_/gutentype/days",
      method: "GET",
      middleware: [ownAccount as any, getDays as any],
    },
    {
      path: "/_/gutentype/days",
      method: "PUT",
      middleware: [
        ownAccount as any,
        expectJson("application/json", { maxLength: 512 * 1024 }) as any,
        putDays as any,
      ],
    },
    {
      path: "/_/gutentype/keys",
      method: "GET",
      middleware: [...account, getKeys as Middleware],
    },
    {
      path: "/_/gutentype/keys",
      method: "PUT",
      middleware: [
        ...account,
        expectJson("application/json", {
          maxLength: 4 * 1024 * 1024,
        }) as Middleware,
        putKeys as Middleware,
      ],
    },
    {
      path: "/_/gutentype/score",
      method: "GET",
      middleware: [...account, getScore as Middleware],
    },
    {
      path: "/_/gutentype/spread",
      method: "GET",
      middleware: [engineReply, getSpread],
    },
    {
      path: "/_/gutentype/leaderboard",
      method: "GET",
      middleware: [engineReply, getLeaderboard as Middleware],
    },
    {
      path: "/_/gutentype/name",
      method: "PUT",
      middleware: [
        ...account,
        expectJson("application/json", { maxLength: 1024 }) as Middleware,
        putName as Middleware,
      ],
    },
    {
      path: "/_/gutentype/name",
      method: "DELETE",
      middleware: [...account, deleteName as Middleware],
    },
    { path: populationPath, method: "GET", middleware: population as any },
    { path: signInDoorsPath, method: "GET", middleware: signInDoors as any },
    { path: "/_/count/{name}", method: "POST", middleware: count as any },
    { path: "/_/count", method: "POST", middleware: countEmpty as any },
    { path: "/_/count/", method: "POST", middleware: countEmpty as any },
  ];
}
