import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { arrive } from "./account-flows.ts";
import { openPage } from "./browser.ts";
import { deleteAccount, signIn, timezoneId } from "./challenge-sync.ts";
import { type Flow, Visit } from "./flows.ts";
import { pictures } from "./front-flows.ts";
import { same, type StreakStanding, streakStanding } from "./profile-streak.ts";

/* Profile, signed in, in a browser that does not hold the account's days yet: nothing is counted before they are known. */

const nothingCounted = `document.querySelector("[data-date], [data-gt-streak]") == null && !/day streak|no typing[,.]|\\b0\\s*(days|in total)/i.test(document.querySelector("main")?.innerText ?? document.body.innerText)`;

/** Keeps every request for the days waiting; `fail` answers them, and the ones to come, as a lost connection does. */
async function holdDays({ page }: Visit) {
  const held: string[] = [];
  let failing = false;
  const fail = (requestId: string) => {
    page
      .call("Fetch.failRequest", { requestId, errorReason: "ConnectionFailed" })
      .catch(() => {}); // The page that asked was left.
  };
  const stop = page.listen(({ method, params }) => {
    if (method !== "Fetch.requestPaused") return;
    if (failing) fail(params.requestId);
    else held.push(params.requestId);
  });
  await page.call("Fetch.enable", {
    patterns: [{ urlPattern: "*/_/gutentype/days" }],
  });
  return {
    fail: () => {
      failing = true;
      held.splice(0).forEach(fail);
    },
    release: async () => {
      stop();
      await page.call("Fetch.disable");
    },
  };
}

async function beforeTheDays(visit: Visit, out: string) {
  const { page, width } = visit;
  await arrive(visit);
  await visit.goTo("/profile");
  const first = await page.until<StreakStanding>(streakStanding);
  const other = new Visit(
    await openPage(page.connection, { width, height: 900 }),
    visit.origin,
    width,
    await visit.newToken!(),
  );
  try {
    await other.page.call("Emulation.setTimezoneOverride", { timezoneId });
    const days = await holdDays(other);
    await signIn(other, other.token!);
    await other.goTo("/profile");
    await other.sees("Reading your days");
    await other.check("nothing is counted while it waits", nothingCounted);
    await writeFile(
      join(out, `profile-before-days-waiting-${width}.png`),
      await other.page.screenshot({ full: true }),
    );
    days.fail();
    await other.sees("The server did not answer");
    await other.check("nor when no answer comes", nothingCounted);
    await pictures(other, out, "profile-before-days-failed");
    await days.release();
    await other.pressButton("Try again");
    same(
      "with an answer, Profile is as in the first browser",
      await other.page.until<StreakStanding>(streakStanding),
      first,
    );
  } finally {
    await other.page.close();
  }
  return async () => {
    await page.evaluate(deleteAccount);
  };
}

export const profileAccountFlows: readonly Flow[] = [
  {
    id: "profile-before-days",
    address: "/profile",
    reach:
      "Sign in on a second browser and open Profile while the server is slow to say which days the account has, and then does not.",
    can: "Read that the days are being read, then that the server did not answer, and press Try again.",
    proof:
      "No day is marked and no number is shown before the server's answer, nor without one. After Try again the calendar and the three numbers are those of the first browser.",
    fresh: true,
    signsIn: true,
    run: beforeTheDays,
  },
];
