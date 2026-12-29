import { type Middleware } from "@fastr/core";
import { ForbiddenError } from "@fastr/errors";
import { type JsonBodyState } from "@fastr/middleware-body";
import {
  nameMaximum,
  nameMinimum,
  type NameResponse,
} from "@gutentype/engine/lib/wire.ts";
import { type User } from "@keybr/database";
import * as unicode from "@unicode/unicode-17.0.0";
import { Model } from "objection";
import blocklist from "../../gutentype-thirdparties/name-blocklist.json" with { type: "json" };
import { nameRemovedTable, nameTable } from "./schema.ts";

type Account = { readonly user: User };

const words = new Set(blocklist.words);
const reserved = new Set([
  "networkchuck",
  "chuck",
  "gutentype",
  "admin",
  "administrator",
  "moderator",
  "support",
  "staff",
  "official",
]);
const unavailable = {
  reason: "That name is unavailable. Choose another name.",
};
class RemovedNameError extends Error {}

// The Unicode package exports its catalogue as default but types it as named exports.
const catalogue =
  "default" in unicode ? (unicode.default as typeof unicode) : unicode;
// Unicode 18 added two scripts after the version in the workspace.
const scripts = [...catalogue.Script_Extensions, "Jurchen", "Seal"].flatMap(
  (script) => {
    try {
      return new RegExp("\\p{Script_Extensions=" + script + "}", "u");
    } catch (error) {
      // Older runtimes reject unknown script names and treat their letters as unassigned.
      if (error instanceof SyntaxError) return [];
      throw error;
    }
  },
);

// A shared letter such as the Japanese long vowel mark can belong to several scripts.
function singleScript(name: string): boolean {
  const letters = name.match(/\p{L}/gu);
  return (
    letters == null ||
    scripts.some((script) => letters.every((letter) => script.test(letter)))
  );
}

/** Keep the displayed spelling separate from the key used for claims and admin removal. */
export function normalizeName(input: string) {
  const name = input.replace(/\p{White_Space}+/gu, " ").trim();
  const folded = name.normalize("NFKC");
  const name_lower = folded.replace(/[ _-]/g, "").toLowerCase();
  return { name, folded, name_lower };
}

// Check words separately so "Cassie" is allowed. Check fragments even across separators.
function blocked(lower: string): boolean {
  const parts = lower.split(/[^\p{L}]+/u);
  const joined = parts.join("");
  return (
    parts.some((word) => words.has(word)) ||
    words.has(joined) ||
    blocklist.fragments.some((word) => joined.includes(word))
  );
}

async function chooseName(
  userId: number,
  input: unknown,
): Promise<NameResponse> {
  if (typeof input !== "string") {
    return { reason: "Enter a display name." };
  }
  // Check before trimming or folding can erase a control or disguise a filler.
  if (
    /[\p{Default_Ignorable_Code_Point}\p{C}]/u.test(input) ||
    /^\p{M}+$/u.test(input)
  ) {
    return unavailable;
  }
  const { name, folded, name_lower } = normalizeName(input);
  const length = [...name].length;
  if (
    length < nameMinimum ||
    length > nameMaximum ||
    [...name_lower].length > nameMaximum
  ) {
    return {
      reason: `Choose a name with ${nameMinimum} to ${nameMaximum} characters.`,
    };
  }
  if (/[^\p{L}\p{Nd} _-]/u.test(folded)) {
    return {
      reason: "Use only letters, digits, spaces, hyphens and underscores.",
    };
  }
  if (!/[\p{L}\p{Nd}]/u.test(folded)) {
    return { reason: "Include at least one letter or digit in your name." };
  }
  if (reserved.has(name_lower) || !singleScript(folded)) {
    return unavailable;
  }
  if (blocked(folded.toLowerCase())) {
    return {
      reason: "That name contains a blocked word. Choose another name.",
    };
  }

  try {
    await Model.knex().transaction(async (trx) => {
      // Update by owner only. An upsert on MySQL could update whoever owns a taken name.
      const owner = { user_id: userId };
      const values = { name, name_lower };
      const changed = await trx(nameTable).where(owner).update(values);
      if (!changed && !(await trx(nameTable).where(owner).first("user_id"))) {
        await trx(nameTable).insert({ ...owner, ...values });
      }
      // Check after locking the listing so a concurrent removal cannot slip between
      // the check and the claim. The log keeps original spellings, including older ones.
      const removed = await trx<{ name: string }>(nameRemovedTable)
        .forShare()
        .pluck("name");
      if (
        removed.some((past) => normalizeName(past).name_lower === name_lower)
      ) {
        throw new RemovedNameError();
      }
      // Roll back a request already in flight when the account was erased.
      if (!(await trx("user").where({ id: userId }).first("id"))) {
        throw new ForbiddenError();
      }
    });
    return { name };
  } catch (err) {
    if (err instanceof RemovedNameError) return unavailable;
    // The unique index settles simultaneous claims. Rethrow unrelated failures for engineReply.
    const { code, errcode } = err as { code?: string; errcode?: number };
    if (errcode === 2067 || code === "ER_DUP_ENTRY") {
      return { reason: "That name is already taken. Choose another name." };
    }
    throw err;
  }
}

/** A refusal goes directly to the name box, without an application error envelope. */
export const putName: Middleware<
  Account & JsonBodyState<{ name?: unknown } | null>
> = async (ctx) => {
  const result = await chooseName(ctx.state.user.id!, ctx.state.body?.name);
  ctx.response.status = "reason" in result ? 400 : 200;
  ctx.response.body = result;
};

/** Voluntarily unlisting a name leaves the rank alone and creates no moderation record. */
export const deleteName: Middleware<Account> = async (ctx) => {
  await Model.knex()(nameTable).where({ user_id: ctx.state.user.id! }).delete();
  ctx.response.body = { name: null } satisfies NameResponse;
};
