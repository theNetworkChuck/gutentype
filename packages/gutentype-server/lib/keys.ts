import { type Middleware } from "@fastr/core";
import {
  BadRequestError,
  ForbiddenError,
  PayloadTooLargeError,
} from "@fastr/errors";
import { type JsonBodyState } from "@fastr/middleware-body";
import { loadBook, type Pack } from "@gutentype/content";
import {
  type CompactKeys,
  type CompactVerse,
  expandVerse,
  keysBatchSize,
  keysMaximum,
  type KeysPage,
  type KeysPut,
  type KeysPutAnswer,
  type NotKeptReason,
  plausiblePace,
  replay,
  timeAsTyped,
  type TypedVerse,
} from "@gutentype/engine";
import { type User } from "@keybr/database";
import { type Knex } from "knex";
import { Model } from "objection";
import { parsePackId } from "./read.ts";
import { ensureDatabase, isSqlite, keystrokesTable } from "./schema.ts";
import { saveScore } from "./score.ts";

type Account = { readonly user: User };

/** Finish times are unique within the account, including repeat readings. */
export async function loadKeys(
  userId: number,
  pack: Pack,
  after: string | null,
  db: Knex = Model.knex(),
): Promise<KeysPage> {
  if (
    after != null &&
    (!/^\d+$/.test(after) || !Number.isSafeInteger(Number(after)))
  ) {
    throw new BadRequestError("Invalid cursor");
  }
  await ensureDatabase(db);
  const page = await db(keystrokesTable)
    .where({ user_id: userId, pack: pack.id })
    .where("finished_at", ">", after == null ? -1 : Number(after))
    .orderBy("finished_at")
    .limit(keysBatchSize + 1)
    .select("book", "chapter", "verse", "finished_at", "touch", "keys");
  const rows: CompactVerse[] = page.slice(0, keysBatchSize).map((row) => ({
    pack: pack.id,
    book: row.book,
    chapter: row.chapter,
    verse: row.verse,
    finishedAt: Number(row.finished_at),
    touch: Boolean(row.touch),
    keys: JSON.parse(row.keys),
  }));
  return {
    rows,
    next: page.length > rows.length ? String(rows.at(-1)!.finishedAt) : null,
  };
}

export const getKeys: Middleware<Account> = async (ctx) => {
  const { query } = ctx.request;
  ctx.response.body = await loadKeys(
    ctx.state.user.id!,
    parsePackId(query.get("pack")),
    query.get("after"),
  );
};

function decode(row: unknown): TypedVerse {
  try {
    return expandVerse(row);
  } catch {
    throw new BadRequestError("Invalid keystroke record");
  }
}

async function validate(body: unknown) {
  const { pack: id, rows } = (body ?? {}) as Partial<KeysPut>;
  const pack = parsePackId(id ?? null);
  if (!Array.isArray(rows))
    throw new BadRequestError("Invalid keystroke batch");
  if (rows.length > keysBatchSize) throw new PayloadTooLargeError();
  // Allow ten minutes of clock skew without letting a device move the sync cursor years ahead.
  const latestFinish = Date.now() + 10 * 60_000;
  const candidates = [];
  const notKept: KeysPutAnswer["notKept"][number][] = [];
  for (const row of rows) {
    if (
      typeof row?.book !== "string" ||
      typeof row.pack !== "string" ||
      !Number.isSafeInteger(row.chapter) ||
      !Number.isSafeInteger(row.verse) ||
      !Number.isSafeInteger(row.finishedAt) ||
      !Array.isArray(row.keys) ||
      typeof row.keys[0] !== "string"
    ) {
      throw new BadRequestError("Invalid keystroke record");
    }
    const { book, chapter, verse } = row;
    const refuse = (reason: NotKeptReason) =>
      notKept.push({ finishedAt: row.finishedAt, reason });
    const text =
      row.pack === pack.id && pack.book(book)
        ? (await loadBook(pack, book)).chapters[chapter - 1]?.[verse - 1]
        : null;
    // A different text may have a different length. Refuse it before decoding
    // the timings, so this refusal never prevents the rest of the batch.
    if (!text || row.keys[0] !== text) {
      refuse("text");
      continue;
    }
    const record = decode(row);
    const { finishedAt, touch } = record;
    // Three clocks (ISC-196). First the pace, on the capped one: a pause cannot carry keys that no person can type.
    // The browser's score leaves out the same verses. Before the finish time, because no later upload changes this.
    if (!plausiblePace(record)) {
      refuse("pace");
      continue;
    }
    if (finishedAt > latestFinish) {
      refuse("clock");
      continue;
    }
    // The speed is on the capped clock too, as in the browser.
    const { speed, accuracy } = replay(record);
    candidates.push({
      // The overlap is judged on the times as typed: during a pause a person was still at this verse.
      start: finishedAt - timeAsTyped(record.keys),
      row: {
        pack: pack.id,
        book,
        chapter,
        verse,
        finished_at: finishedAt,
        touch,
        speed,
        accuracy,
        keys: JSON.stringify(row.keys),
      },
    });
  }
  candidates.sort((a, b) => a.row.finished_at - b.row.finished_at);
  return { candidates, notKept };
}

type Candidate = Awaited<ReturnType<typeof validate>>["candidates"][number];

const identity = [
  "finished_at",
  "pack",
  "book",
  "chapter",
  "verse",
  "keys",
] as const;

/** The same typing, sent once more because an answer never arrived. */
const same = (row: Candidate["row"], kept: Candidate["row"] | undefined) =>
  kept != null &&
  Boolean(kept.touch) === row.touch && // The database answers with 0 or 1.
  identity.every((column) => String(kept[column]) === String(row[column]));

/**
 * Stored intervals are disjoint, on the times as typed. Only the first finish after this start
 * can conflict. A finish exactly at the start of another verse is fine.
 */
async function overlaps(
  trx: Knex.Transaction,
  userId: number,
  start: number,
  end: number,
) {
  const next = await trx(keystrokesTable)
    .where({ user_id: userId })
    .where("finished_at", ">", start)
    .orderBy("finished_at")
    .first("finished_at", "keys");
  if (next == null) return false;
  const [, times] = JSON.parse(next.keys) as CompactKeys;
  return (
    Number(next.finished_at) - times.reduce((sum, ms) => sum + ms, 0) < end
  );
}

/** Keeps what it can, and answers with what it did not keep. */
export async function saveKeys(
  userId: number,
  body: unknown,
  db: Knex = Model.knex(),
  maximum = keysMaximum,
): Promise<KeysPutAnswer> {
  const { candidates, notKept } = await validate(body);
  if (!candidates.length) return { notKept };
  await ensureDatabase(db);
  await db.transaction(async (trx) => {
    // Reserve the writer before checking intervals, as in the sign-in limits.
    // A second device must see the first one's finishes and updated score.
    if (isSqlite(db)) {
      await trx.raw("UPDATE ?? SET touch = touch WHERE 0", [keystrokesTable]);
    } else {
      await trx("user").where({ id: userId }).forUpdate().first("id");
    }
    const last = await trx(keystrokesTable)
      .where({ user_id: userId })
      .orderBy("finished_at", "desc")
      .first("finished_at");
    const latest = Number(last?.finished_at ?? -Infinity);
    const held = await trx(keystrokesTable)
      .where({ user_id: userId })
      .count({ n: "*" })
      .first();
    const room = maximum - Number(held?.n);
    let previous = -Infinity;
    let appended: number | null = 0;
    const accepted: (Candidate["row"] & { user_id: number })[] = [];
    for (const { start, row } of candidates) {
      const refuse = (reason: NotKeptReason) =>
        notKept.push({ finishedAt: row.finished_at, reason });
      if (
        start < latest &&
        (await overlaps(trx, userId, start, row.finished_at))
      ) {
        const kept = await trx(keystrokesTable)
          .where({ user_id: userId, finished_at: row.finished_at })
          .first(...identity, "touch");
        if (!same(row, kept)) refuse("overlap");
        continue;
      }
      if (start < previous) {
        if (!same(row, accepted.at(-1))) refuse("overlap");
        continue;
      }
      if (accepted.length >= room) {
        refuse("full");
        continue;
      }
      accepted.push({ user_id: userId, ...row });
      previous = row.finished_at;
      if (!row.touch && appended != null)
        appended = previous < latest ? null : appended + 1;
    }
    if (accepted.length) {
      await trx(keystrokesTable).insert(accepted);
      await saveScore(trx, userId, appended);
    }
    // If the account was deleted after the session check, undo both writes.
    if ((await trx("user").where({ id: userId }).first("id")) == null)
      throw new ForbiddenError();
  });
  return { notKept };
}

export const putKeys: Middleware<Account & JsonBodyState<unknown>> = async (
  ctx,
) => {
  const answer = await saveKeys(ctx.state.user.id!, ctx.state.body);
  if (answer.notKept.length > 0) ctx.response.body = answer;
  else ctx.response.status = 204;
};
