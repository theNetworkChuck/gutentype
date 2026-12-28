/* The day records of someone who signed out by opening the sign-out address, which no page of theirs has seen. */
import { test } from "node:test";
import { deepEqual, equal, isFalse, isTrue } from "rich-assert";
import { type DayRecord } from "./daily/contract.ts";
import { IdbDays } from "./daily/local.ts";
import { type Erasures } from "./days/erasures.ts";
import { eraseSignedOut } from "./signed-out.ts";

const day = (date: string, minutes: number): DayRecord => ({
  date,
  minutes,
  goal: 30,
  met: minutes >= 30,
});
const theirs = day("2027-01-02", 31);
const guests = day("2027-01-03", 12);

function noted(): Erasures {
  const ids = new Set<string>();
  return {
    list: () => [...ids],
    add: (id) => void ids.add(id),
    remove: (id) => void ids.delete(id),
  };
}

/** A browser with an account's day in it, and, after a page without a session, a day of nobody's. */
async function browser({ seen }: { seen: boolean }) {
  const factory = new IDBFactory();
  const local = new IdbDays(factory);
  await local.setOwner("u1", 30);
  await local.put([theirs], "u1");
  if (seen) {
    await local.setOwner(null);
    await local.put([guests], null);
  }
  return { factory, local };
}

for (const seen of [false, true]) {
  test(`the account's days go, ${seen ? "once a page without a session has hidden them" : "before any page has read them"}, and nobody else's`, async () => {
    const { factory, local } = await browser({ seen });
    const erasures = noted();
    isTrue(await eraseSignedOut("u1", factory, erasures));
    deepEqual(erasures.list(), []);
    const guest = await local.setOwner(null);
    deepEqual(guest.days, seen ? [guests] : []);
    // Signed in again, this browser has only what was typed here without an account.
    const { days, temporary } = await local.setOwner("u1", 30);
    deepEqual(days, seen ? [guests] : []);
    equal(temporary, false);
  });
}

for (const seen of [false, true]) {
  test(`another account's days stay, ${seen ? "put away" : "on show"}`, async () => {
    const { factory, local } = await browser({ seen });
    isTrue(await eraseSignedOut("u2", factory, noted()));
    const { days } = await local.setOwner("u1", 30);
    deepEqual(days, seen ? [theirs, guests] : [theirs]);
  });
}

test("without storage there is nothing to erase, and nothing fails", async () => {
  isTrue(await eraseSignedOut("u1", null, noted()));
});

test("a browser whose storage does not open is told apart, and erases the days as the next page loads", async () => {
  const { factory } = await browser({ seen: false });
  const stuck = {
    open: () => ({}), // Never answers.
  } as unknown as IDBFactory;
  const erasures = noted();
  isFalse(await eraseSignedOut("u1", stuck, erasures));
  deepEqual(erasures.list(), ["u1"]);
  const next = new IdbDays(factory);
  await next.setOwner(null, null, erasures.list());
  deepEqual((await next.setOwner("u1", 30)).days, []);
});
