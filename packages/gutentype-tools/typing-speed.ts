#!/usr/bin/env bun
/*
 * ISC-89: how long one keystroke keeps the main thread, on Learn and on a Read chapter, three runs of each.
 *
 *   bun packages/gutentype-tools/typing-speed.ts --chrome <binary> [--origin http://localhost:3951] \
 *     [--save <file>] [--compare <file>]
 *
 * `--save` writes the numbers; `--compare` checks them against saved ones and exits 1 when a key got slower, or when
 * they were taken with another Chrome or on another machine.
 * The method is in docs/TYPING-SPEED.md.
 */
import { parseArgs } from "node:util";
import { benchOf, measureAll, saveAndCompare } from "./lib/typing-speed.ts";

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
const { chrome, origin } = values;
const verdicts = await saveAndCompare(
  values,
  () => benchOf(chrome),
  async () => {
    const report = await measureAll(chrome, origin, (run) => {
      const { page, cpu, busy, load } = run;
      console.log(
        `${page.padEnd(13)} ${cpu.keys} keys: median ${ms(cpu.median)}, 95th percentile ${ms(cpu.p95)} ` +
          `(wall ${ms(busy.median)}, ${ms(busy.p95)}); load ${load.map((value) => value.toFixed(1)).join(" to ")}`,
      );
    });
    console.log(`${report.browser}, ${report.machine}`);
    return report;
  },
);
for (const { page, number, limit, slowest, pass } of verdicts) {
  console.log(
    `${pass ? "PASS" : "FAIL"} ${page} ${number}: ${ms(slowest)}, limit ${ms(limit)}`,
  );
  if (!pass) {
    process.exitCode = 1;
  }
}
