import { type CompactVerse } from "./record.ts";

// The signed-in routes use the same account header as days. No account id in any body.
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

/** PUT keys. All rows belong to this pack. A successful merge answers 204. */
export type KeysPut = {
  readonly pack: string;
  readonly rows: readonly CompactVerse[];
};
export const keysBatchSize = 100;
// Also stop short of the server's 4 MiB body limit, even for unusually large rows.
export const keysBatchBytes = 3 * 1024 * 1024;
export const minAverageKeyMs = 20;
export const maxVerseWpm = 250;

/** GET score. A rank is for the best score, even when the current score differs. */
export type ScoreResponse = {
  readonly score: number | null;
  readonly best: number | null;
  readonly keyboardVerses: number;
  readonly place: number | null;
  readonly ranked: number;
  readonly name: string | null;
};

/** GET spread. No spread below the minimum. Exact integer bands preserve ties. */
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
  /** One neighbour each side of the viewer's row, empty without a listing. */
  readonly around: readonly LeaderboardRow[];
};

/** PUT name, or DELETE with no body. The response carries a plain reason on refusal. */
export const nameMinimum = 3;
export const nameMaximum = 20;
export type NamePut = { readonly name: string };
export type NameResponse =
  { readonly name: string | null } | { readonly reason: string };
