#!/usr/bin/env bun
/*
 * ISC-89: how long one keystroke keeps the main thread, on Learn and on a Read chapter, three runs of each.
 *
 *   bun packages/gutentype-tools/typing-speed.ts --chrome <binary> [--origin http://localhost:3951] \
 *     [--save <file>] [--compare <file>]
 *
 * `--save` writes the numbers; `--compare` checks them against saved ones and exits 1 when a key got slower.
 * The method is in docs/TYPING-SPEED.md.
 */
import { readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { compare, measureAll, type Report } from "./lib/typing-speed.ts";

const { values } = parseArgs({
  options: {
    chrome: { type: "string", default: process.env.GUTENTYPE_CHROME },
    origin: { type: "string", default: "http://localhost:3951" },
    save: { type: "string" },
    compare: { type: "string" },
  },
});
if (values.chrome == null) {
  throw new Error("Pass --chrome <binary>, or set GUTENTYPE_CHROME");
}
const ms = (value: number) => `${value.toFixed(2)} ms`;
const report = await measureAll(values.chrome, values.origin, (run) => {
  const { page, cpu, busy, load } = run;
  console.log(
    `${page.padEnd(13)} ${cpu.keys} keys: median ${ms(cpu.median)}, 95th percentile ${ms(cpu.p95)} ` +
      `(wall ${ms(busy.median)}, ${ms(busy.p95)}); load ${load.map((value) => value.toFixed(1)).join(" to ")}`,
  );
});
console.log(`${report.browser}, ${report.machine}`);
if (values.save != null) {
  await writeFile(values.save, JSON.stringify(report, null, 2) + "\n");
}
if (values.compare != null) {
  const baseline: Report = JSON.parse(await readFile(values.compare, "utf8"));
  for (const { page, number, limit, slowest, pass } of compare(
    baseline,
    report,
  )) {
    console.log(
      `${pass ? "PASS" : "FAIL"} ${page} ${number}: ${ms(slowest)}, limit ${ms(limit)}`,
    );
    if (!pass) {
      process.exitCode = 1;
    }
  }
}
