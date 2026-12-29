import {
  accountHeader,
  keysAgreement,
  keysStore,
  type KeysSyncResult,
  openKeys,
  score,
  scorePath,
  type ScoreResponse,
  spreadMinimum,
  spreadPath,
  type SpreadResponse,
} from "@gutentype/engine";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { accountOfPage } from "../days/store.ts";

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

const integer = (n: number) => Number.isSafeInteger(n) && n >= 0;

/** Ties share a place. The viewer is never added to the public counts. */
export function spreadRank(
  value: number,
  spread: SpreadResponse,
): ScoreRank | null {
  if (
    !spread ||
    !integer(spread.ranked) ||
    spread.ranked < spreadMinimum ||
    !Array.isArray(spread.bands)
  )
    return null;
  let total = 0;
  let place = 1;
  for (const band of spread.bands) {
    if (!band || !integer(band.score) || !integer(band.count) || !band.count)
      return null;
    total += band.count;
    if (band.score > value) place += band.count;
  }
  return total === spread.ranked
    ? { kind: "spread", place, ranked: total }
    : null;
}

async function publicSpread(signal: AbortSignal): Promise<SpreadResponse> {
  const response = await fetch(spreadPath, {
    credentials: "omit",
    referrerPolicy: "no-referrer",
    cache: "no-store",
    signal,
  });
  return response.status === 200 ? response.json() : null;
}

async function accountRank(
  owner: string,
  signal: AbortSignal,
): Promise<ScoreRank | null> {
  const response = await fetch(scorePath, {
    credentials: "same-origin",
    headers: { [accountHeader]: owner },
    cache: "no-store",
    signal,
  });
  if (response.status !== 200) return null;
  const { place, ranked, best }: ScoreResponse = await response.json();
  if (
    best == null ||
    !integer(best) ||
    place == null ||
    !integer(place) ||
    place < 1 ||
    !integer(ranked) ||
    ranked < spreadMinimum ||
    place > ranked
  )
    return null;
  return { kind: "account", place, ranked, best };
}

type Access = { owner: string | null; result: KeysSyncResult };

export function useScore(): ScoreView {
  const snapshot = useSyncExternalStore(
    keysStore.subscribe,
    keysStore.getSnapshot,
    keysStore.getSnapshot,
  );
  const [access, setAccess] = useState<Access | null>(null);
  const [spread, setSpread] = useState<SpreadResponse>(null);
  const [rank, setRank] = useState<ScoreRank | null>(null);
  useEffect(() => {
    const account = accountOfPage();
    let live = true;
    void openKeys(account, keysStore)
      .catch(() => "unavailable" as const)
      .then((result) => {
        if (live) setAccess({ owner: account?.id ?? null, result });
      });
    return () => {
      live = false;
    };
  }, []);

  const { owner, records, pending } = snapshot;
  const local = useMemo(() => score(records), [records]);
  const ready = !pending && access?.owner === owner && local.score != null;
  // Fetch once when a guest qualifies. A new verse changes only the local calculation.
  const guest = ready && owner == null;
  useEffect(() => {
    if (!guest) return;
    const abort = new AbortController();
    void publicSpread(abort.signal)
      .catch(() => null)
      .then((value) => {
        if (!abort.signal.aborted) setSpread(value);
      });
    return () => abort.abort();
  }, [guest]);

  // The store publishes an acknowledgement even if the rows themselves did not change.
  useEffect(() => {
    if (
      !ready ||
      owner == null ||
      access?.result === "refused" ||
      access?.result === "consent-required" ||
      !keysAgreement.has(owner)
    )
      return;
    const abort = new AbortController();
    const refresh = async () => {
      // One that waits for the clock can wait for days, and the rank is right without it.
      if ((await keysStore.sendable(owner)).length || abort.signal.aborted)
        return;
      const next = await accountRank(owner, abort.signal).catch(() => null);
      if (!abort.signal.aborted) setRank(next);
    };
    void refresh();
    return () => abort.abort();
  }, [access, owner, ready, snapshot]);

  if (!access || pending) return { state: "pending" };
  if (access.owner !== owner) return { state: "unavailable" };
  if (local.score == null)
    return {
      state: "waiting",
      remaining: local.remaining,
      touchOnly: local.needsKeyboard,
    };
  return {
    state: "ready",
    score: local.score,
    rank: guest ? spreadRank(local.score, spread) : rank,
  };
}
