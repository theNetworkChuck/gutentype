import { type TypedVerse } from "../record.ts";
import { type KeysLedger, KeysNotErased, missingTotal } from "../store.ts";
import { type NotKeptReason } from "../wire.ts";
import { keysAgreement } from "./agreement.ts";

type Row = {
  owner: string | null;
  /** Typed signed out, and waiting for this account to agree. */
  heldFor?: string;
  readonly verse: TypedVerse;
  sent: boolean;
  notKept?: NotKeptReason;
};

/** Test-only: one browser's record in memory, as `KeysStore` describes it. */
export class MemoryKeysStore implements KeysLedger {
  rows: Row[];
  owner: string | null;
  /** The browser does not let us remove anything. */
  stuck = false;

  constructor(rows: Row[] = [], owner: string | null = null) {
    this.rows = rows;
    this.owner = owner;
  }

  load = async () => {};

  getSnapshot = () => ({
    owner: this.owner,
    records: this.rows
      .filter(
        ({ owner, heldFor }) =>
          owner === this.owner || (owner == null && heldFor === this.owner),
      )
      .filter(
        ({ sent, notKept }) => !sent || notKept == null || notKept === "pace",
      )
      .map(({ verse }) => verse),
    pending: false,
    temporary: false,
  });

  subscribe = () => () => {};

  record = (verse: TypedVerse) => {
    this.rows.push({ owner: this.owner, verse, sent: false });
  };

  setOwner = async (owner: string | null) => {
    if (owner != null) {
      for (const row of this.rows) {
        if (row.owner != null) continue;
        row.heldFor ??= owner;
        if (row.heldFor === owner && keysAgreement.has(owner)) {
          row.owner = owner;
        }
      }
    }
    this.owner = owner;
  };

  unsent = async (owner: string) =>
    this.rows
      .filter((row) => row.owner === owner && !row.sent)
      .map(({ verse }) => verse);

  sendable = async (owner: string) =>
    this.rows
      .filter((row) => row.owner === owner && !row.sent && row.notKept == null)
      .map(({ verse }) => verse);

  missing = async (owner: string) => {
    const missing = { unsent: 0, clock: 0, overlap: 0, text: 0, full: 0 };
    for (const row of this.rows) {
      if (row.owner !== owner || row.notKept === "pace") continue;
      if (!row.sent) missing.unsent++;
      if (row.notKept != null) missing[row.notKept]++;
    }
    return missing;
  };

  markSent = async (
    owner: string,
    verses: readonly TypedVerse[],
    notKept?: ReadonlyMap<number, NotKeptReason>,
  ) => {
    for (const row of this.rows) {
      if (row.owner !== owner || !verses.includes(row.verse)) continue;
      row.notKept = notKept?.get(row.verse.finishedAt);
      row.sent = row.notKept !== "clock";
    }
  };

  merge = async (owner: string, verses: readonly TypedVerse[]) => {
    if (owner !== this.owner) return;
    for (const verse of verses) {
      const have = this.rows.find(
        (row) =>
          row.owner === owner && row.verse.finishedAt === verse.finishedAt,
      );
      if (have != null) have.sent = true;
      else this.rows.push({ owner, verse, sent: true });
    }
  };

  clear = async (owner: string, shown = 0) => {
    if (this.stuck) throw new Error("blocked");
    const missing = await this.missing(owner);
    if (missingTotal(missing) > shown) throw new KeysNotErased(missing);
    this.rows = this.rows.filter((row) => row.owner !== owner);
  };

  settled = async () => {};
}
