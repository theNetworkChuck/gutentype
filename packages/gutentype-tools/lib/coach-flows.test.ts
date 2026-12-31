/// <reference lib="dom" />
import "./flows.ts";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import { deepEqual, equal, isTrue } from "rich-assert";
import {
  coachFlows,
  findForbiddenCopy,
  idbCountExpression,
  readerTruth,
  readOwnedDbName,
  readOwnedStoreName,
} from "./coach-flows.ts";
import { keysLineFlows } from "./keys-line-flows.ts";
import { learnEngineFlows } from "./learn-engine-flows.ts";
import { coachSeed, coachSeedExpression } from "./seed.ts";

const now = Date.UTC(2026, 11, 30, 18);

test("every coach and keys-line flow has a unique valid id and required fields", () => {
  const combined = [...coachFlows, ...keysLineFlows];
  const ids = combined.map(({ id }) => id);
  deepEqual([...new Set(ids)], ids);
  for (const flow of combined) {
    isTrue(/^[a-z0-9-]+$/.test(flow.id), `valid id: ${flow.id}`);
    isTrue(flow.address.startsWith("/"), `address starts with /: ${flow.id}`);
    isTrue(flow.reach.length > 0, `reach non-empty: ${flow.id}`);
    isTrue(flow.can.length > 0, `can non-empty: ${flow.id}`);
    isTrue(flow.proof.length > 0, `proof non-empty: ${flow.id}`);
    equal(flow.fresh, true, `fresh: ${flow.id}`);
  }
});

test("every F14 flow id named in ISA.md is covered", () => {
  const present = new Set([
    ...coachFlows.map(({ id }) => id),
    ...keysLineFlows.map(({ id }) => id),
    ...learnEngineFlows.map(({ id }) => id),
  ]);
  const required = [
    "coach-no-wait",
    "coach-note",
    "coach-doing",
    "coach-chart",
    "coach-chapters",
    "coach-work",
    "coach-early",
    "coach-no-records",
    "chapter-result",
    "chapter-result-again",
    "drill-result",
    "read-mark",
    "learn-keys-line",
    "learn-history-parity",
    "coach-speed",
    "coach-look",
    "coach-reader",
    "coach-signed-out",
    "coach-no-model",
    "coach-parity",
    "engine-lesson-reason",
    "engine-learn-glance",
  ];
  for (const id of required) {
    isTrue(present.has(id), `missing required flow id: ${id}`);
  }
});

test("findForbiddenCopy catches sample, gamification, scolding, and sermon words", () => {
  deepEqual(findForbiddenCopy("sample, until keystrokes are saved"), [
    "sample",
  ]);
  deepEqual(findForbiddenCopy("You earned a new badge!"), ["badge"]);
  deepEqual(findForbiddenCopy("Reach Level 5 today"), ["Level 5"]);
  deepEqual(findForbiddenCopy("Streak broken!"), ["Streak broken"]);
  deepEqual(findForbiddenCopy("A short devotional for today"), ["devotional"]);
  deepEqual(
    findForbiddenCopy(
      "You type 90.2 words a minute with 97.5% of keys right. Flat since Nov 3.",
    ),
    [],
  );
});

test("idbCountExpression reads the owned Read database (gutentype-read-owned)", async () => {
  equal(readOwnedDbName, "gutentype-read-owned");
  equal(readOwnedStoreName, "rows");
  const factory = new IDBFactory();
  const count = () =>
    new Function(
      "indexedDB",
      `return ${idbCountExpression(readOwnedDbName, readOwnedStoreName)}`,
    )(factory) as Promise<number>;
  equal(await count(), 0);

  const seed = await coachSeed(12, now);
  await new Function("indexedDB", `return ${coachSeedExpression(seed)}`)(
    factory,
  );
  equal(await count(), 12);
});

test("readerTruth produces deterministic ground truth for the four ISC-211 typists", async () => {
  for (const count of [1, 12, 87, 530] as const) {
    const seed = await coachSeed(count, now);
    const info = readerTruth(count, seed);
    equal(info.verses, count);
    equal(info.withRecords, count);
    equal(info.expectedVerdict, count === 1 ? "Started" : "Flat");
    isTrue(info.meanWpm > 0);
    isTrue(info.meanAcc > 0 && info.meanAcc <= 100);
    isTrue(info.approxScore > 0);
    isTrue(info.lastVerse?.startsWith("acts 13:") ?? false);
  }
});

test("coach-lines-check.sh passes on this checkout", () => {
  const script = join(import.meta.dirname, "../scripts/coach-lines-check.sh");
  const out = execFileSync("bash", [script], { encoding: "utf8" });
  isTrue(out.includes("ok   thin-fork-check.sh passed"));
  // The count says that the search ran.
  for (const what of [
    "model API key setting in server source",
    "model provider host in gutentype source",
  ]) {
    isTrue(new RegExp(`^ok   no ${what} \\([1-9]\\d* files`, "m").test(out));
  }
});
