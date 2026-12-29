/*
 * Gutentype's initdb (ISC-70): creates Keybr's and Gutentype's tables and turns on sqlite WAL with a busy timeout.
 * It writes no row: unlike Keybr's `devenv/initdb.ts`, it never seeds a login token. Safe to run on every start.
 *
 *   node --import @keybr/tsl packages/gutentype-server/lib/cli/initdb.ts
 *   Add --drop-engine only for rollback, after stopping the server and copying the database.
 *
 * Reads the database settings the server reads (DATABASE_CLIENT, DATABASE_FILENAME, ...), from the environment or
 * the dotenv files Keybr's config loads.
 */
import { Env, makeKnex } from "@keybr/config";
import { initDatabase } from "../schema.ts";
import { dropEngineTables } from "./schema.ts";

const drop = process.argv.length === 3 && process.argv[2] === "--drop-engine";
if (!drop && process.argv.length !== 2) {
  throw new Error("usage: initdb.ts [--drop-engine]");
}
Env.probeFilesSync();
const knex = makeKnex();
try {
  if (drop) {
    await dropEngineTables(knex);
    console.log("Engine tables removed.");
  } else {
    await initDatabase(knex);
    console.log("Database schema is ready. No rows were written.");
  }
} finally {
  await knex.destroy();
}
