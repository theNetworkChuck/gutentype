import { BadRequestError, ForbiddenError } from "@fastr/errors";
import { type DayRecord } from "@gutentype/challenge/lib/daily/contract.ts";
import { localDate } from "@gutentype/challenge/lib/daily/dates.ts";
import {
  isDayRecordBatch,
  mergeDayRecords,
} from "@gutentype/challenge/lib/daily/day-records.ts";
import { type Knex } from "knex";
import { Model } from "objection";
import { dayTable, ensureDatabase } from "./schema.ts";

/** More than ten years of days; a longer history is sent in parts. */
export const maxDaysPerPut = 4000;

/**
 * The last date that is not in the future for someone somewhere: tomorrow in UTC. The server does not know a person's
 * time zone, and the clocks furthest ahead (UTC+14) are never more than one date past UTC.
 */
export function latestDay(now: Date = new Date()): string {
  return localDate(new Date(now.getTime() + 24 * 60 * 60 * 1000), "UTC");
}

/** The body of a PUT, or 400 for the whole of it when any record is out of bounds (ISC-133). */
export function parseDays(body: unknown, now?: Date): DayRecord[] {
  const days = (body as { days?: unknown } | null)?.days;
  if (
    !Array.isArray(days) ||
    days.length > maxDaysPerPut ||
    !isDayRecordBatch(days, latestDay(now))
  ) {
    throw new BadRequestError("Invalid day records");
  }
  return days;
}

const toDay = (row: any): DayRecord => ({
  date: String(row.date),
  minutes: Number(row.minutes),
  goal: Number(row.goal),
  met: Boolean(row.met),
});

/** The person's day records, oldest first. */
export async function loadDays(
  userId: number,
  knex: Knex = Model.knex(),
): Promise<DayRecord[]> {
  await ensureDatabase(knex);
  const rows = await knex(dayTable)
    .where({ user_id: userId })
    .orderBy("date")
    .select("date", "minutes", "goal", "met");
  return rows.map(toDay);
}

/** Merges records into the person's days by `mergeDayRecords`: the larger minutes win, and a met day stays met. */
export async function saveDays(
  userId: number,
  days: readonly DayRecord[],
  knex: Knex = Model.knex(),
): Promise<void> {
  await ensureDatabase(knex);
  await knex.transaction(async (trx) => {
    for (let i = 0; i < days.length; i += 100) {
      const batch = days.slice(i, i + 100);
      // The write comes first: it takes the lock, so no other worker changes a day between the read and the merge.
      await trx(dayTable)
        .insert(batch.map((day) => ({ user_id: userId, ...day })))
        .onConflict(["user_id", "date"])
        .ignore();
      const rows = await trx(dayTable)
        .where({ user_id: userId })
        .whereIn(
          "date",
          batch.map(({ date }) => date),
        )
        .select("date", "minutes", "goal", "met");
      const have = new Map(rows.map((row) => [String(row.date), toDay(row)]));
      for (const day of mergeDayRecords([...have.values()], batch)) {
        const old = have.get(day.date)!;
        if (
          day.minutes !== old.minutes ||
          day.goal !== old.goal ||
          day.met !== old.met
        ) {
          await trx(dayTable)
            .where({ user_id: userId, date: day.date })
            .update({ minutes: day.minutes, goal: day.goal, met: day.met });
        }
      }
    }
    // An account deleted while this request was on its way must not get its days back (ISC-134).
    if ((await trx("user").where({ id: userId }).first("id")) == null) {
      throw new ForbiddenError();
    }
  });
}
