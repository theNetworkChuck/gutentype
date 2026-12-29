// ISC-167. Run separately from the in-memory suites to measure disk and elapsed time.
// bun x tsnode packages/gutentype-tests/lib/store-storage.ts
import { equal, ok } from "node:assert/strict";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { loadBook, Pack } from "@gutentype/content";
import {
  compactVerse,
  expandVerse,
  keysBatchSize,
  makeTypist,
  type VerseLocation,
} from "@gutentype/engine";
import { loadKeys, saveKeys } from "@gutentype/server/lib/keys.ts";
import {
  ensureDatabase,
  keystrokesTable,
  scoreTable,
} from "@gutentype/server/lib/schema.ts";
import { makeKnex } from "@keybr/config";

const accounts = 100;
const attempts = 2000;
const pack = Pack.BSB;
const verses: { ref: VerseLocation; text: string }[] = [];
for (const { id } of pack.info.books) {
  const { chapters } = await loadBook(pack, id);
  for (const [c, chapter] of chapters.entries()) {
    for (const [v, text] of chapter.entries()) {
      if (text)
        verses.push({
          ref: { pack: pack.id, book: id, chapter: c + 1, verse: v + 1 },
          text,
        });
    }
  }
}
equal(verses.length, pack.info.verses - pack.info.omitted.length);

function history(id: number) {
  const typist = makeTypist({ seed: id });
  return Array.from({ length: attempts }, (_, i) => {
    const { ref, text } = verses[((id - 1) * attempts + i) % verses.length];
    return compactVerse(
      typist.verse(ref, text, Date.UTC(2025, 0, 1) + i * 300_000),
    );
  });
}

function summary(samples: number[]) {
  samples.sort((a, b) => a - b);
  const middle = Math.floor(samples.length / 2);
  return {
    median: (samples[middle - 1] + samples[middle]) / 2,
    max: samples.at(-1)!,
  };
}

const dir = await mkdtemp(resolve("store-measure-"));
const filename = join(dir, "scratch.sqlite");
process.env.DATABASE_CLIENT = "sqlite";
process.env.DATABASE_FILENAME = filename;
const db = makeKnex();
try {
  await ensureDatabase(db);
  const saves: number[] = [];
  const reads: number[] = [];
  const sizes: number[] = [];
  let before = 0;
  for (let id = 1; id <= accounts; id++) {
    await db("user").insert({
      id,
      email: `reader${id}@example.com`,
      name: `Reader ${id}`,
    });
    const rows = history(id);
    const start = performance.now();
    for (let i = 0; i < attempts; i += keysBatchSize) {
      await saveKeys(
        id,
        { pack: pack.id, rows: rows.slice(i, i + keysBatchSize) },
        db,
      );
    }
    saves.push(performance.now() - start);
    const [{ page_count, page_size }] = await db.raw(
      "select * from pragma_page_count, pragma_page_size",
    );
    const size = page_count * page_size;
    sizes.push(size - before);
    before = size;
  }
  await db.raw("PRAGMA wal_checkpoint(TRUNCATE)");
  const bytes = (await stat(filename)).size;
  equal(bytes, before);
  equal(
    Number((await db(keystrokesTable).count({ n: "*" }).first())!.n),
    accounts * attempts,
  );
  equal(
    (
      await db(scoreTable)
        .where({ keyboard_verses: attempts })
        .whereNotNull("best")
    ).length,
    accounts,
  );
  for (let id = 1; id <= accounts; id++) {
    const start = performance.now();
    let count = 0;
    let after: string | null = null;
    do {
      const { rows, next } = await loadKeys(id, pack, after, db);
      for (const row of rows) expandVerse(row);
      count += rows.length;
      after = next;
    } while (after != null && count < attempts);
    equal(after, null);
    reads.push(performance.now() - start);
    equal(count, attempts);
  }
  const saveMs = summary(saves);
  const readMs = summary(reads);
  const accountBytes = summary(sizes);
  console.log({
    accounts,
    attempts,
    bytes,
    meanBytes: bytes / accounts,
    accountBytes,
    saveMs,
    readMs,
  });
  ok(accountBytes.max <= 3_000_000);
  ok(saveMs.max <= 2000);
  ok(readMs.max <= 500);
} finally {
  await db.destroy();
  await rm(dir, { recursive: true, force: true });
}
