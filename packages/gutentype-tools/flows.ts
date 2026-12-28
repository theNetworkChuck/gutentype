#!/usr/bin/env bun
/*
 * ISC-93: visits every page and state of the site in a real browser, at 1440 and 390 pixels, checks that each one
 * works, and takes a picture of it.
 *
 *   bun packages/gutentype-tools/flows.ts --chrome <binary> --out <folder> [--origin http://localhost:3951] \
 *     [--only <flow id>]... [--sign-in] [--after]
 *   bun packages/gutentype-tools/flows.ts --write-list
 *
 * `--sign-in` adds the signed-in flows: it needs the server's own DATABASE_* settings in the environment, because it
 * puts a sign-in link in that (scratch) database. `--after` leaves out what the redesign removes on purpose. A flow
 * asked for by name that cannot run is an error.
 * `--write-list` writes docs/FLOWS.md from the list. The setup is in that file.
 */
import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { parseArgs, promisify } from "node:util";
import { Browser } from "./lib/browser.ts";
import { flows, runFlows, wantedFlows } from "./lib/flows.ts";
import { flowsPage } from "./lib/flows-page.ts";

const { values } = parseArgs({
  options: {
    "chrome": { type: "string", default: process.env.GUTENTYPE_CHROME },
    "origin": { type: "string", default: "http://localhost:3951" },
    "out": { type: "string" },
    "only": { type: "string", multiple: true, default: [] },
    "sign-in": { type: "boolean", default: false },
    "after": { type: "boolean", default: false },
    "write-list": { type: "boolean", default: false },
  },
});

async function newToken(email?: string): Promise<string> {
  const { stdout } = await promisify(execFile)(
    "node",
    [
      "--no-deprecation",
      "--import",
      "@keybr/tsl",
      "--import",
      "@keybr/test-env-bundler",
      `${import.meta.dirname}/sign-in-link.ts`,
      ...(email == null ? [] : [email]),
    ],
    { timeout: 30_000 },
  );
  return stdout.trim().split("\n").at(-1)!;
}

if (values["write-list"]) {
  await writeFile(`${import.meta.dirname}/docs/FLOWS.md`, flowsPage(flows));
} else {
  const { chrome, out, only, after, "sign-in": signIn } = values;
  if (chrome == null || out == null) {
    throw new Error("Pass --chrome <binary> and --out <folder>");
  }
  const wanted = wantedFlows({ only, after, signIn });
  await mkdir(out, { recursive: true });
  const outcomes = await runFlows(
    {
      origin: values.origin,
      out,
      wanted,
      token: signIn ? newToken : null,
      launch: (profile) => Browser.launch(chrome, profile),
    },
    ({ flow, width, error, overflow }) => {
      const wide = overflow > 0 ? ` (${overflow} px too wide)` : "";
      console.log(
        error == null
          ? `PASS ${flow.id} ${width}${wide}`
          : `FAIL ${flow.id} ${width}${wide}: ${error}`,
      );
    },
  );
  const failed = outcomes.filter(({ error }) => error != null);
  console.log(
    `${outcomes.length - failed.length} passed, ${failed.length} failed`,
  );
  const leftOut = flows.filter((flow) => !wanted.includes(flow));
  if (only.length === 0 && leftOut.length > 0) {
    console.log(`Left out: ${leftOut.map(({ id }) => id).join(", ")}`);
  }
  if (failed.length > 0 || outcomes.length === 0) {
    process.exitCode = 1;
  }
}
