import { type CompactVerse } from "./record.ts";

// Signed-in requests name the account in this header, never in a body.
// Content depends on the engine, so a cross-package test keeps the literals equal.
export const accountHeader = "X-Gutentype-Account";
export const keysPath = "/_/gutentype/keys";
export const scorePath = "/_/gutentype/score";
export const spreadPath = "/_/gutentype/spread";
export const leaderboardPath = "/_/gutentype/leaderboard";
export const namePath = "/_/gutentype/name";

/** GET keys by pack. Pass the opaque cursor from the preceding page until next is null. */
export type KeysQuery = { readonly pack: string; readonly after?: string };
export type KeysPage = {
  readonly rows: readonly CompactVerse[];
  readonly next: string | null;
};

/**
 * PUT keys for one pack. 204: every entry is with the account, the ones it had already included. Otherwise the server
 * keeps what it can and answers 200 with `KeysPutAnswer`. Only malformed or oversized batches get 4xx.
 */
export type KeysPut = {
  readonly pack: string;
  readonly rows: readonly CompactVerse[];
};
/**
 * Why an entry was not kept. "pace": faster than a person can type. "clock": finished more than ten minutes ahead of
 * the server's clock, the one reason that passes with time. "overlap": at the same time as a verse the account has.
 * "text": not this verse's text, or not this translation. "full": the account has `keysMaximum` verses already.
 */
export const notKeptReasons = [
  "pace",
  "clock",
  "overlap",
  "text",
  "full",
] as const;
export type NotKeptReason = (typeof notKeptReasons)[number];
/** The entries that were not kept, by their finish time. Every other entry of the batch was. */
export type KeysPutAnswer = {
  readonly notKept: readonly {
    readonly finishedAt: number;
    readonly reason: NotKeptReason;
  }[];
};
/** The most verses one account keeps, about five times the whole Bible. */
export const keysMaximum = 150_000;
export const keysBatchSize = 100;
// Also stop short of the server's 4 MiB body limit, even for unusually large rows.
export const keysBatchBytes = 3 * 1024 * 1024;
export const minAverageKeyMs = 20;
export const maxVerseWpm = 250;

/** GET score. Everywhere, place = 1 + the number of people with a strictly higher best score. */
export type ScoreResponse = {
  readonly score: number | null;
  readonly best: number | null;
  readonly keyboardVerses: number;
  readonly place: number | null;
  readonly ranked: number;
  readonly name: string | null;
};

/**
 * GET spread. Below 20 ranked people, 204 means there is no spread yet.
 * It has no body, so clients must skip parsing. Exact integer bands preserve ties.
 */
export const spreadMinimum = 20;
export type ScoreBand = { readonly score: number; readonly count: number };
export type SpreadResponse = {
  readonly ranked: number;
  readonly bands: readonly ScoreBand[];
} | null;

/** GET leaderboard. Unnamed accounts occupy places but never have a public row. */
export const leaderboardLimit = 100;
export type LeaderboardRow = {
  readonly name: string;
  readonly score: number;
  readonly place: number;
};
export type LeaderboardResponse = {
  readonly top: readonly LeaderboardRow[];
  /** The viewer's row and one neighbour each side, empty when signed out or unranked. */
  readonly around: readonly LeaderboardRow[];
  /** The viewer's own listed name, if any. */
  readonly you: string | null;
};

export const nameMinimum = 3;
export const nameMaximum = 20;
export type NamePut = { readonly name: string };
/**
 * PUT answers 200 {name}. DELETE takes no body and answers 200 {name: null}.
 * A refusal is 400 {reason} with a plain sentence.
 */
export type NameResponse =
  { readonly name: string | null } | { readonly reason: string };
