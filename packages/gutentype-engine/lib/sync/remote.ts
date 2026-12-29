import { type CompactVerse, expandVerse, type TypedVerse } from "../record.ts";
import {
  accountHeader,
  keysBatchBytes,
  keysBatchSize,
  keysPath,
  type KeysPut,
  type NotKeptReason,
  notKeptReasons,
} from "../wire.ts";

/**
 * "refused": the session belongs to another account than the one named, or to nobody, and nothing was read or stored.
 * "malformed": the server does not take this request, now or later. Null: it cannot be reached or did not answer.
 */
type Failure = "refused" | "malformed" | null;

export type Page = {
  readonly rows: readonly TypedVerse[];
  readonly next: string | null;
};

const answerMs = 20_000;
const uploadMs = 60_000;

async function ask<T>(
  accountId: string,
  path: string,
  init: RequestInit,
  timeoutMs: number,
  read: (response: Response) => Promise<T | null>,
): Promise<T | Failure> {
  // Not `AbortSignal.timeout`: Safari has it from 16 on.
  const abort = new AbortController();
  const timer = setTimeout(() => {
    abort.abort();
  }, timeoutMs);
  try {
    const response = await fetch(path, {
      credentials: "same-origin",
      cache: "no-store",
      signal: abort.signal,
      ...init,
      headers: { ...init.headers, [accountHeader]: accountId },
    });
    switch (response.status) {
      case 403:
      case 409:
        return "refused";
      case 400:
      case 413:
        return "malformed";
    }
    return response.ok ? await read(response) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** One page of the account's record. A row that is not a typed verse of this translation is left out. */
export function getPage(
  accountId: string,
  pack: string,
  after?: string,
  timeoutMs = answerMs,
): Promise<Page | Failure> {
  const query = new URLSearchParams({ pack });
  if (after != null) query.set("after", after);
  return ask<Page>(
    accountId,
    `${keysPath}?${query}`,
    { method: "GET", headers: { accept: "application/json" } },
    timeoutMs,
    async (response) => {
      const body = (await response.json()) as {
        rows?: unknown;
        next?: unknown;
      } | null;
      if (!Array.isArray(body?.rows)) return null;
      const { rows, next } = body;
      if (next != null && typeof next !== "string") return null;
      return {
        rows: rows
          .map(typedVerse)
          .filter((row) => row != null)
          .filter((row) => row.pack === pack),
        next: next ?? null,
      };
    },
  );
}

/** What the server did not keep of a batch, by finish time. It has every other entry. */
export type NotKept = ReadonlyMap<number, NotKeptReason>;

/** Sends one batch. An answer this page cannot read is no answer: nothing is taken to be kept on the strength of it. */
export function putBatch(
  accountId: string,
  batch: KeysPut,
): Promise<NotKept | Failure> {
  return ask<NotKept>(
    accountId,
    keysPath,
    {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(batch),
    },
    uploadMs,
    async (response) => {
      if (response.status === 204) return new Map();
      if (response.status !== 200) return null;
      const body = (await response.json()) as { notKept?: unknown } | null;
      return Array.isArray(body?.notKept) ? notKeptOf(body.notKept) : null;
    },
  );
}

function notKeptOf(entries: readonly unknown[]): NotKept | null {
  const notKept = new Map<number, NotKeptReason>();
  for (const entry of entries) {
    const { finishedAt, reason } = (entry ?? {}) as Record<string, unknown>;
    const known = notKeptReasons.find((one) => one === reason);
    if (typeof finishedAt !== "number" || known == null) return null;
    notKept.set(finishedAt, known);
  }
  return notKept;
}

export function typedVerse(value: unknown): TypedVerse | null {
  try {
    return expandVerse(value);
  } catch {
    return null;
  }
}

/** The rows by translation, each batch within the server's bounds on entries and on the size of a body. */
export function* batches(rows: readonly CompactVerse[]): Generator<KeysPut> {
  const encoder = new TextEncoder();
  for (const pack of new Set(rows.map((row) => row.pack))) {
    let batch: CompactVerse[] = [];
    let bytes = 0;
    for (const row of rows) {
      if (row.pack !== pack) continue;
      const size = encoder.encode(JSON.stringify(row)).length + 1;
      if (
        batch.length === keysBatchSize ||
        (batch.length > 0 && bytes + size > keysBatchBytes)
      ) {
        yield { pack, rows: batch };
        batch = [];
        bytes = 0;
      }
      batch.push(row);
      bytes += size;
    }
    yield { pack, rows: batch };
  }
}
