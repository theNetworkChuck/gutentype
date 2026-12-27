import { type LocalDate } from "../daily/contract.ts";
import { localDate } from "../daily/dates.ts";

/** More than ten years of days, the most one request may carry; a longer history is sent in parts. */
export const maxDaysPerPut = 4000;

/**
 * The last date that is not in the future for someone somewhere: tomorrow in UTC. The server does not know a person's
 * time zone, and the clocks furthest ahead (UTC+14) are never more than one date past UTC. The browser asks the same
 * question before it sends, so one record made under a wrong clock does not hold back all the others.
 */
export function latestDay(now: Date = new Date()): LocalDate {
  return localDate(new Date(now.getTime() + 24 * 60 * 60 * 1000), "UTC");
}
