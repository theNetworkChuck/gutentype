import { accountHeader } from "@gutentype/content";
import { type DayRecord } from "../daily/contract.ts";
import { isDayRecord } from "../daily/day-records.ts";
import { latestDay } from "./bounds.ts";

/**
 * The account's records; "refused" when the session belongs to another account than the one named, and then nothing
 * was read or stored; null when the server cannot be reached or gives no records for any other reason.
 */
export type RemoteAnswer = readonly DayRecord[] | "refused" | null;

/** "signed out": nobody is signed in in this browser any more, or the account is deleted. */
export type RemoteRead = RemoteAnswer | "signed out";

/**
 * The account's copy of the day records (CONTRACTS § 8), used only while signed in. Each request names the account it
 * is for, because the session can change in another tab.
 */
export type RemoteDays = {
  get(accountId: string): Promise<RemoteRead>;
  /** Sends records to be merged, and answers with what the account now holds for their dates. */
  put(accountId: string, days: readonly DayRecord[]): Promise<RemoteAnswer>;
};

export const daysPath = "/_/gutentype/days";

const timeoutMs = 20_000;

async function ask(
  accountId: string,
  headers: Record<string, string>,
  init: RequestInit,
): Promise<RemoteRead> {
  // Not `AbortSignal.timeout`: Safari has it from 16 on.
  const abort = new AbortController();
  const timer = setTimeout(() => {
    abort.abort();
  }, timeoutMs);
  try {
    const response = await fetch(daysPath, {
      credentials: "same-origin",
      cache: "no-store",
      signal: abort.signal,
      ...init,
      headers: { ...headers, [accountHeader]: accountId },
    });
    if (response.status === 409) return "refused";
    if (response.status === 403) return "signed out";
    if (!response.ok) return null;
    const body = (await response.json()) as { days?: unknown } | null;
    if (body == null || !Array.isArray(body.days)) return null;
    const latest = latestDay();
    return body.days.filter((day) => isDayRecord(day, latest));
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export class HttpDays implements RemoteDays {
  get(accountId: string): Promise<RemoteRead> {
    return ask(accountId, { accept: "application/json" }, { method: "GET" });
  }

  async put(
    accountId: string,
    days: readonly DayRecord[],
  ): Promise<RemoteAnswer> {
    const body = JSON.stringify({ days });
    const answer = await ask(
      accountId,
      { "accept": "application/json", "content-type": "application/json" },
      {
        method: "PUT",
        body,
        // The last minutes of a visit are sent as the page is left. A browser refuses a long body kept alive.
        keepalive: body.length < 32_000,
      },
    );
    return answer === "signed out" ? null : answer;
  }
}
