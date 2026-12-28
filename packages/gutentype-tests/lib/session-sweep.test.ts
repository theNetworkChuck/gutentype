/*
 * Expired session files are deleted when the server starts and once a day; `/privacy` says so. Nothing else is: a
 * session still in its 14 days, one with no expiry, and a file that is not a session all stay.
 */
import { deepEqual, equal } from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { mkdir, mkdtemp, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mock, test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { Application } from "@fastr/core";
import { sweepSessions, sweepSessionsDaily } from "@gutentype/server";
import { DataDir } from "@keybr/config";
import { LockFile } from "@sosimple/fsx-lockfile";
import { exponentialDelay } from "@sosimple/retry";
import { kMain, startApp, TestContext } from "./server-harness.ts";

const context = new TestContext();
const inSeconds = (seconds: number) => Math.floor(Date.now() / 1000) + seconds;
const session = (expires: number | null) =>
  JSON.stringify({ expires, data: { userId: 1 } });

async function put(dir: string, name: string, text: string) {
  await mkdir(join(dir, name.slice(0, 2)), { recursive: true });
  await writeFile(join(dir, name.slice(0, 2), name.slice(2)), text);
}

const files = async (dir: string) =>
  (await readdir(dir, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => entry.parentPath.slice(-2) + entry.name)
    .sort();

/** Waits until the directory holds these files, for up to two seconds. */
async function becomes(dir: string, names: readonly string[]) {
  for (let i = 0; i < 40; i++) {
    if (String(await files(dir)) === String(names)) return;
    await delay(50);
  }
  deepEqual(await files(dir), names);
}

test("only a session file whose own expiry has passed is deleted", async () => {
  const dir = await mkdtemp(join(tmpdir(), "gt-sweep-"));
  await put(dir, "aaExpired", session(inSeconds(-3600)));
  await put(dir, "abLive", session(inSeconds(3600)));
  await put(dir, "acJustNow", session(inSeconds(-5))); // A request may be renewing it right now.
  await put(dir, "adNoExpiry", session(null));
  await put(dir, "aeBroken", "{");
  await put(dir, "afOther", '{"expires":"1"}');
  equal(await sweepSessions(dir), 1);
  deepEqual(await files(dir), [
    "abLive",
    "acJustNow",
    "adNoExpiry",
    "aeBroken",
    "afOther",
  ]);
  equal(await sweepSessions(join(dir, "nowhere")), 0);
});

test("a session renewed after the sweep read it is not deleted", async () => {
  const dir = await mkdtemp(join(tmpdir(), "gt-sweep-"));
  await put(dir, "aaRenewed", session(inSeconds(-3600)));
  const { parse } = JSON;
  let reads = 0;
  // The sweep has the old text in hand when a request's save lands.
  const parsing = mock.method(JSON, "parse", (text: string) => {
    if (reads++ === 0) {
      writeFileSync(join(dir, "aa", "Renewed"), session(inSeconds(1209600)));
    }
    return parse(text);
  });
  try {
    equal(await sweepSessions(dir), 0);
  } finally {
    parsing.mock.restore();
  }
  deepEqual(await files(dir), ["aaRenewed"]);
});

test("a session being saved is left alone, and the sweep leaves no lock behind", async () => {
  const dir = await mkdtemp(join(tmpdir(), "gt-sweep-"));
  await put(dir, "aaSaving", session(inSeconds(-3600)));
  await put(dir, "abExpired", session(inSeconds(-3600)));
  const saving = await LockFile.lock(join(dir, "aa", "Saving"), {
    retryLimit: 1,
    delayer: exponentialDelay(10),
  });
  equal(await sweepSessions(dir), 1);
  await saving.writeFile(session(inSeconds(1209600)));
  await saving.commit();
  deepEqual(await files(dir), ["aaSaving"]);
});

test("the sweep runs at once and then every day, once per directory", async () => {
  mock.timers.enable({ apis: ["setInterval"] });
  try {
    const dir = await mkdtemp(join(tmpdir(), "gt-sweep-"));
    await put(dir, "aaFirst", session(inSeconds(-3600)));
    await put(dir, "zzLive", session(inSeconds(3600)));
    sweepSessionsDaily(dir);
    await becomes(dir, ["zzLive"]);
    await put(dir, "aaSecond", session(inSeconds(-3600)));
    sweepSessionsDaily(dir); // Every request asks; only the first starts anything.
    await delay(200);
    deepEqual(await files(dir), ["aaSecond", "zzLive"]);
    mock.timers.tick(24 * 60 * 60 * 1000);
    await becomes(dir, ["zzLive"]);
  } finally {
    mock.timers.reset();
  }
});

test("the server sweeps its own session files from its first request", async () => {
  const dir = context.get(DataDir).dataPath("sessions");
  await put(dir, "aaExpired", session(inSeconds(-3600)));
  await put(dir, "abLive", session(inSeconds(3600)));
  equal(
    (await startApp(context.get(Application, kMain)).GET("/privacy").send())
      .status,
    200,
  );
  await becomes(dir, ["abLive"]);
});
