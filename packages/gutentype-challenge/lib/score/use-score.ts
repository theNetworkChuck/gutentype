/** One-based place. "ranked" counts the accounts, never the signed-out visitor. */
export type ScoreRank = {
  readonly place: number;
  readonly ranked: number;
} & (
  | { readonly kind: "account"; readonly best: number }
  | { readonly kind: "spread" }
);

/** Only keyboard verses typed in Read count. A missing rank never hides a known score. */
export type ScoreView =
  | { readonly state: "pending" | "unavailable" }
  | {
      readonly state: "waiting";
      readonly remaining: number;
      readonly touchOnly: boolean;
    }
  | {
      readonly state: "ready";
      readonly score: number;
      readonly rank: ScoreRank | null;
    };

// Stub for 4c (ISC-161, ISC-162, ISC-179). Replace with the score from the
// browser store and either the account's rank or a local place from the public
// spread. Never send a signed-out score. All pages use this same hook.
const fixture: ScoreView = {
  state: "ready",
  score: 515,
  rank: { kind: "account", best: 515, place: 312, ranked: 2418 },
};

export function useScore(): ScoreView {
  return fixture;
}
