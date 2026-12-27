import { type DailyFunctions } from "./contract.ts";

/** Use the browser's current zone on each call, including after travel. */
export const localDate: DailyFunctions["localDate"] = (
  at = new Date(),
  timeZone,
) => {
  if (timeZone == null) {
    const year = String(at.getFullYear()).padStart(4, "0");
    const month = String(at.getMonth() + 1).padStart(2, "0");
    const day = String(at.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }
  const parts = new Intl.DateTimeFormat("en", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(at);
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${part("year").padStart(4, "0")}-${part("month")}-${part("day")}`;
};

export function isLocalDate(value: unknown): value is string {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    value.startsWith("0000")
  ) {
    return false;
  }
  // Date.parse normalizes some impossible dates, including February 30.
  const ms = Date.parse(value);
  return (
    Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value
  );
}

/** A half-open interval. Find actual local midnights, even on a 23-hour day. */
export function splitTyping(elapsedMs: number, end: number) {
  if (
    !Number.isFinite(elapsedMs) ||
    elapsedMs < 0 ||
    !Number.isFinite(new Date(end).getTime())
  )
    throw new RangeError();
  const parts: { date: string; elapsedMs: number }[] = [];
  let start = end - Math.min(elapsedMs, 86_400_000);
  while (start < end) {
    const at = new Date(start);
    const date = localDate(at);
    const until = Math.min(end, at.setHours(24, 0, 0, 0));
    if (!isLocalDate(date) || !(until > start)) throw new RangeError();
    parts.push({ date, elapsedMs: until - start });
    start = until;
  }
  return parts;
}
