import { type DayRecord } from "../daily/contract.ts";
import { isDayRecord } from "../daily/day-records.ts";
import { latestDay } from "./bounds.ts";

/** The account's copy of the day records (CONTRACTS § 8), used only while signed in. */
export type RemoteDays = {
  /** The account's records, or null when the server cannot be reached or refuses. */
  get(): Promise<DayRecord[] | null>;
  /** Sends records to be merged; false when the server cannot be reached or refuses. */
  put(days: readonly DayRecord[]): Promise<boolean>;
};

export const daysPath = "/_/gutentype/days";

const timeoutMs = 20_000;

export class HttpDays implements RemoteDays {
  async get(): Promise<DayRecord[] | null> {
    try {
      const response = await fetch(daysPath, {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) return null;
      const body = (await response.json()) as { days?: unknown } | null;
      if (body == null || !Array.isArray(body.days)) return null;
      const latest = latestDay();
      return body.days.filter((day) => isDayRecord(day, latest));
    } catch {
      return null;
    }
  }

  async put(days: readonly DayRecord[]): Promise<boolean> {
    if (days.length === 0) return true;
    const body = JSON.stringify({ days });
    try {
      const response = await fetch(daysPath, {
        method: "PUT",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "content-type": "application/json" },
        body,
        // The last minutes of a visit are sent as the page is left. A browser refuses a long body kept alive.
        keepalive: body.length < 32_000,
        signal: AbortSignal.timeout(timeoutMs),
      });
      return response.ok;
    } catch {
      return false;
    }
  }
}
