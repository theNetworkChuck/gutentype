import { readFile, rm } from "node:fs/promises";
import { Logger } from "@keybr/logger";
import { File } from "@sosimple/fsx-file";
import { LockFile } from "@sosimple/fsx-lockfile";
import { exponentialDelay } from "@sosimple/retry";
import { listFiles } from "./purge.ts";

/*
 * Keybr's session store deletes an expired session file only when its own browser comes back with the cookie, so the
 * files of browsers that never do would pile up for ever.
 */

const dayMs = 24 * 60 * 60 * 1000;

/** A request that loaded its session just before the end may still be renewing it, so a file is left this much longer. */
const graceSeconds = 60;

async function isExpired(path: string, now: number): Promise<boolean> {
  const expires = JSON.parse(await readFile(path, "utf8"))?.expires;
  return (
    typeof expires === "number" &&
    expires + graceSeconds < Math.floor(now / 1000)
  );
}

/**
 * Reads the file again and deletes it under the lock that every save of a session takes, so that no save can land
 * between the two. A file that is locked is being saved: it stays.
 */
async function removeIfExpired(path: string, now: number): Promise<boolean> {
  return await LockFile.withLock(
    new File(path),
    { retryLimit: 1, delayer: exponentialDelay(10) },
    async (lock) => {
      const expired = await isExpired(path, now);
      if (expired) {
        await rm(path);
      }
      await lock.rollback(); // A commit would put the lock's empty file in the session's place.
      return expired;
    },
  );
}

/** Deletes the session files whose own expiry has passed, and answers how many. Every other file stays. */
export async function sweepSessions(
  dir: string,
  now = Date.now(),
): Promise<number> {
  let swept = 0;
  for (const path of await listFiles(dir)) {
    try {
      if ((await isExpired(path, now)) && (await removeIfExpired(path, now))) {
        swept += 1;
      }
    } catch {
      // Not a session file, or one being written or deleted right now: leave it to the next sweep.
    }
  }
  return swept;
}

const swept = new Set<string>();

/**
 * Sweeps now and once a day from now on. The gate calls it on every request, and only the first in each worker process
 * starts anything: there is no earlier point where Gutentype knows the data directory. Two workers sweeping at once
 * do no harm.
 */
export function sweepSessionsDaily(dir: string): void {
  if (swept.has(dir)) {
    return;
  }
  swept.add(dir);
  const sweep = () => {
    sweepSessions(dir).catch((err: any) => {
      Logger.warn("Old sessions not deleted: %s", String(err?.code ?? "error"));
    });
  };
  sweep();
  setInterval(sweep, dayMs).unref();
}
