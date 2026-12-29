import { type Middleware } from "@fastr/core";
import { ForbiddenError } from "@fastr/errors";
import { type JsonBodyState } from "@fastr/middleware-body";
import {
  nameMaximum,
  nameMinimum,
  type NameResponse,
} from "@gutentype/engine/lib/wire.ts";
import { type User } from "@keybr/database";
import { Model } from "objection";
import blocklist from "../../gutentype-thirdparties/name-blocklist.json" with { type: "json" };
import { nameTable } from "./schema.ts";

type Account = { readonly user: User };

const words = new Set(blocklist.words);

/** Save the spelling people see and compare its lowercase form, including for admin removal. */
export function normalizeName(input: string) {
  const name = input
    .normalize("NFKC")
    .replace(/[\p{White_Space}\uFEFF]+/gu, " ")
    .trim();
  return { name, name_lower: name.toLowerCase() };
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
  const values = normalizeName(input);
  const { name } = values;
  const length = [...name].length;
  if (length < nameMinimum || length > nameMaximum) {
    return {
      reason: `Choose a name with ${nameMinimum} to ${nameMaximum} characters.`,
    };
  }
  if (/[^\p{L}\p{Nd} _-]/u.test(name)) {
    return {
      reason: "Use only letters, digits, spaces, hyphens and underscores.",
    };
  }
  if (!/[\p{L}\p{Nd}]/u.test(name)) {
    return { reason: "Include at least one letter or digit in your name." };
  }
  if (blocked(values.name_lower)) {
    return {
      reason: "That name contains a blocked word. Choose another name.",
    };
  }

  try {
    await Model.knex().transaction(async (trx) => {
      // Update by owner only. An upsert on MySQL could update whoever owns a taken name.
      const owner = { user_id: userId };
      const changed = await trx(nameTable).where(owner).update(values);
      if (!changed && !(await trx(nameTable).where(owner).first("user_id"))) {
        await trx(nameTable).insert({ ...owner, ...values });
      }
      // Roll back a request already in flight when the account was erased.
      if (!(await trx("user").where({ id: userId }).first("id"))) {
        throw new ForbiddenError();
      }
    });
    return { name };
  } catch (err) {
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
