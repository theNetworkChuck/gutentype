import { useEffect, useSyncExternalStore } from "react";
import { type DayRecord } from "./daily/contract.ts";
import { mergeDayRecords } from "./daily/day-records.ts";
import { HttpDays, type RemoteDays } from "./days/remote.ts";
import { type DaysStore, type DaysView } from "./days/store.ts";

type Answer = {
  readonly state: "asking" | "answered" | "failed" | "signed out";
  readonly days: readonly DayRecord[];
};

const nothing: Answer = { state: "asking", days: [] };

/**
 * What the server says the account holds, for a page that counts days. `DaysStore` shows this browser's copy at once
 * and does not say whether the account's days are in it yet, so a browser that has just signed in counts zero days.
 */
export class AccountDays {
  readonly #remote: Pick<RemoteDays, "get">;
  readonly #listeners = new Set<() => void>();
  #answer: Answer = nothing;
  #asking = false;

  constructor(remote: Pick<RemoteDays, "get"> = new HttpDays()) {
    this.#remote = remote;
  }

  answer = (): Answer => this.#answer;

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  /** Asks unless there is an answer already: the store brings what is typed later. */
  async ask(accountId: string): Promise<void> {
    if (this.#asking || this.#answer.state === "answered") return;
    this.#asking = true;
    this.#set(nothing);
    try {
      const days = await this.#remote.get(accountId);
      // "refused" is another account's session: the store hears it too, and says that the page is out of date.
      this.#set(
        days === "signed out"
          ? { state: days, days: [] }
          : days == null || days === "refused"
            ? { state: "failed", days: [] }
            : { state: "answered", days },
      );
    } finally {
      this.#asking = false;
    }
  }

  #set(answer: Answer): void {
    this.#answer = answer;
    for (const listener of this.#listeners) listener();
  }
}

/** The page's one: a page is loaded for one person. */
export const accountDays = new AccountDays();

export type KnownDays = {
  /**
   * "known": count them. "reading": this browser or the server has not answered yet. "unknown": the server did not
   * answer, or the page is for someone who is not signed in here any more; show no number and no day then.
   */
  readonly state: "known" | "reading" | "unknown";
  readonly days: readonly DayRecord[];
  /** Why they are unknown: the server says that nobody is signed in in this browser. Asking again will not help. */
  readonly signedOut?: boolean;
};

/** The days to count for the person the page is for; `accountId` is null when nobody is signed in. */
export function useKnownDays(
  view: DaysView,
  accountId: string | null,
  account: AccountDays = accountDays,
): KnownDays {
  const { state, days } = useSyncExternalStore(
    account.subscribe,
    account.answer,
    account.answer,
  );
  useEffect(() => {
    if (accountId == null) return;
    const ask = () => {
      void account.ask(accountId);
    };
    ask();
    // As the store does: looked at again, a page that got no answer asks once more.
    window.addEventListener("focus", ask);
    return () => {
      window.removeEventListener("focus", ask);
    };
  }, [account, accountId]);
  const signedOut = state === "signed out";
  if (accountId != null && (view.moved || state === "failed" || signedOut)) {
    return { state: "unknown", days: [], signedOut };
  }
  if (view.pending || (accountId != null && state === "asking")) {
    return { state: "reading", days: [] };
  }
  return {
    state: "known",
    days: accountId == null ? view.days : mergeDayRecords(days, view.days),
  };
}

/** Asks the server again, for the days on show and for the store. */
export async function askAgain(
  accountId: string,
  store: DaysStore,
  account: AccountDays = accountDays,
): Promise<void> {
  await Promise.all([account.ask(accountId), store.sync()]);
}
