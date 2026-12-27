import { type LocalDate } from "../daily/contract.ts";
import { localDate } from "../daily/dates.ts";

/**
 * The last date that is not in the future for someone somewhere: tomorrow in UTC. The server does not know a person's
 * time zone, and the clocks furthest ahead (UTC+14) are never more than one date past UTC. The browser is
 * stricter: it sends nothing dated after the person's own today.
 */
export function latestDay(now: Date = new Date()): LocalDate {
  return localDate(new Date(now.getTime() + 24 * 60 * 60 * 1000), "UTC");
}
