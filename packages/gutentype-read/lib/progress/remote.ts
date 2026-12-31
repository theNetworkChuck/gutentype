import { accountHeader } from "@gutentype/content";
import { isVerseRow, toVerseRow, type VerseRow } from "./rows.ts";

/** One account's rows on the server (CONTRACTS § 2), used only on a page made for that account. */
export type RemoteReadRows = {
  /** The account's rows for a pack, or null when the server cannot be reached or refuses. */
  get(pack: string): Promise<VerseRow[] | null>;
  /** Sends rows the account does not have yet; false when the server cannot be reached or refuses. */
  put(rows: readonly VerseRow[]): Promise<boolean>;
};

export const readSyncPath = "/_/gutentype/read";

/** How long the account may take to answer before its rows count as not read. */
const answerMs = 15_000;
/** How long the account may take to receive rows before they count as not sent. A sign-out waits for it. */
const uploadMs = 60_000;

/**
 * `GET /_/gutentype/read?pack=<id>` and `PUT /_/gutentype/read {rows}`. Each request names its account, and the server
 * refuses it when another one is signed in by now. Every failure is quiet.
 */
export class HttpReadRows implements RemoteReadRows {
  readonly #owner: string;

  constructor(owner: string) {
    this.#owner = owner;
  }

  async get(pack: string): Promise<VerseRow[] | null> {
    try {
      const response = await fetch(
        `${readSyncPath}?pack=${encodeURIComponent(pack)}`,
        {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
          headers: { accept: "application/json", [accountHeader]: this.#owner },
          signal: AbortSignal.timeout(answerMs),
        },
      );
      if (!response.ok) return null;
      const body = (await response.json()) as { rows?: unknown };
      if (body == null || !Array.isArray(body.rows)) return null;
      return body.rows
        .filter(isVerseRow)
        .filter((r) => r.pack === pack)
        .map(toVerseRow);
    } catch {
      return null;
    }
  }

  async put(rows: readonly VerseRow[]): Promise<boolean> {
    if (rows.length === 0) return true;
    try {
      const response = await fetch(readSyncPath, {
        method: "PUT",
        credentials: "same-origin",
        cache: "no-store",
        headers: {
          "content-type": "application/json",
          [accountHeader]: this.#owner,
        },
        body: JSON.stringify({ rows: rows.map(toVerseRow) }),
        signal: AbortSignal.timeout(uploadMs),
      });
      return response.ok;
    } catch {
      return false;
    }
  }
}
