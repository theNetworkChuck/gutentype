#!/usr/bin/env bun
/*
 * ISC-207: what one keystroke on a Read chapter costs in this build, with the mark in view, against the release before,
 * the two taking turns on this machine. Five pairs at 1440 and five at 390.
 *
 *   bun packages/gutentype-tools/typing-pairs.ts --chrome <binary> --base <origin of the release before> \
 *     --head <origin of this build> --save <file>
 *
 * It prints each run, then PASS or FAIL for each number, and exits 1 on a failure. The saved file is the baseline that
 * the flows `coach-speed` and `typing-latency-read` ask for in GUTENTYPE_TYPING_BASELINE.
 * What it needs is in docs/TYPING-SPEED.md.
 */
import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { widths } from "./lib/flows.ts";
import { comparePairs, measurePairs } from "./lib/typing-speed.ts";

const { values } = parseArgs({
  options: {
    chrome: { type: "string", default: process.env.GUTENTYPE_CHROME },
    base: { type: "string" },
    head: { type: "string" },
    save: { type: "string" },
  },
});
const { chrome, base, head, save } = values;
if (chrome == null || base == null || head == null || save == null) {
  throw new Error(
    "Pass --chrome <binary>, --base <origin>, --head <origin> and --save <file>",
  );
}
const ms = (value: number) => `${value.toFixed(3)} ms`;
const report = await measurePairs(chrome, { base, head }, widths, (run) => {
  const { page, width, pair, cpu, load } = run;
  console.log(
    `${width} ${page} pair ${pair} ${run.head ? "head" : "base"}: median ${ms(cpu.median)}, ` +
      `95th percentile ${ms(cpu.p95)}; load ${load.map((value) => value.toFixed(1)).join(" to ")}`,
  );
});
await writeFile(save, JSON.stringify(report, null, 2) + "\n");
console.log(`${report.browser}, ${report.machine}`);
for (const { width, number, slowest, limit, pass } of comparePairs(
  report.runs,
)) {
  console.log(
    `${pass ? "PASS" : "FAIL"} ${width} ${number}: ${ms(slowest)}, limit ${ms(limit)}`,
  );
  if (!pass) process.exitCode = 1;
}
