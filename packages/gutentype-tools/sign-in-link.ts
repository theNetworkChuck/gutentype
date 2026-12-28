/*
 * Prints the token of a new sign-in link for someone@example.com, or for the address given, good once for 15 minutes, and sends no email.
 * For checking the signed-in pages on a scratch database; it refuses any database but a local sqlite file.
 *
 *   node --import @keybr/tsl --import @keybr/test-env-bundler packages/gutentype-tools/sign-in-link.ts [address]
 */
/* eslint-disable n/no-extraneous-import -- a checking script; the workspace always has both packages */
import { createLoginToken } from "@gutentype/server";
import { Env, makeKnex } from "@keybr/config";

if (
  Env.getString("DATABASE_CLIENT") !== "sqlite" ||
  Env.getString("COOKIE_DOMAIN") !== "localhost"
) {
  throw new Error("Only for a local server with a sqlite database");
}
const knex = makeKnex();
try {
  console.log(await createLoginToken(process.argv[2] ?? "someone@example.com"));
} finally {
  await knex.destroy();
}
