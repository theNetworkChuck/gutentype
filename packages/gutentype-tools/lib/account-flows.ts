import { setTimeout as delay } from "node:timers/promises";
import { accountHeader } from "@gutentype/content";
import {
  day,
  deleteAccount,
  inDatabase,
  kept,
  named,
  removeOldAccount,
  signIn,
  timezoneId,
  typed,
} from "./challenge-sync.ts";
import { type Flow, type Visit } from "./flows.ts";
import { pictures } from "./front-flows.ts";

/* The account page when it is older than the site, and the ways a session ends without its Sign out button. */

/** Signed in, agreed, and one day typed and kept. */
export async function arrive(visit: Visit): Promise<void> {
  const { page } = visit;
  await removeOldAccount(visit);
  await page.call("Emulation.setTimezoneOverride", { timezoneId });
  await visit.goTo("/robots.txt");
  await page.evaluate(typed([day(0, 13)]));
  await signIn(visit, await visit.newToken!());
  await visit.goTo("/account");
  await visit.pressButton("I agree");
  await visit.check("the day is kept", `${kept}.then((n) => n === 1)`);
}

/** Requests to delete the account lose the account's name on the way: what a page from before the header sends. */
async function withoutName(visit: Visit): Promise<() => Promise<void>> {
  const { page } = visit;
  const stop = page.listen(({ method, params }) => {
    if (method !== "Fetch.requestPaused") return;
    const headers = Object.entries<string>(params.request.headers)
      .filter(([name]) => name.toLowerCase() !== accountHeader.toLowerCase())
      .map(([name, value]) => ({ name, value }));
    page
      .call("Fetch.continueRequest", { requestId: params.requestId, headers })
      .catch(() => {});
  });
  await page.call("Fetch.enable", {
    patterns: [{ urlPattern: "*/_/account" }],
  });
  return async () => {
    await page.call("Fetch.disable");
    stop();
  };
}

/** Another site to a browser, whatever answers there, with a link to the sign-out address. */
async function linkElsewhere(visit: Visit): Promise<void> {
  const elsewhere = new URL("/robots.txt", visit.origin);
  elsewhere.hostname =
    elsewhere.hostname === "127.0.0.1" ? "localhost" : "127.0.0.1";
  await visit.goTo(elsewhere.href);
  await visit.page.evaluate(
    `document.body.innerHTML = '<a href="${visit.origin}/auth/logout">A link</a>'`,
  );
  await visit.followLink("A link");
  await visit.check("the link leads here", `location.pathname === "/account"`);
}

/** Whose days are in this browser: on show, and put away for an account. */
const holds = inDatabase(
  "readonly",
  `(store, settings) => {
    const owner = settings.get("owner"), saved = settings.get("savedAccount"), days = store.getAll();
    return () => [owner.result != null, saved.result?.days.length ?? 0, days.result.length].join();
  }`,
);

async function outOfDate(visit: Visit, out: string) {
  const { page } = visit;
  await arrive(visit);
  const restore = await withoutName(visit);
  try {
    await page.evaluate("window.confirm = () => true");
    await visit.pressButton("Delete account");
    await visit.sees(
      "This page is out of date",
      "Your account was not deleted.",
      "the site was updated after this page was loaded",
    );
  } finally {
    await restore();
  }
  await visit.check(
    "the account is still there",
    `fetch("/_/gutentype/days", { ${named} }).then((r) => r.status === 200)`,
  );
  await pictures(visit, out, "account-out-of-date");
  await visit.pressButton("Load the page again");
  await visit.sees("Signed in as");
  return async () => {
    await page.evaluate("window.confirm = () => true");
    await visit.pressButton("Delete account");
    await visit.check(
      "the account page is left",
      `location.pathname !== "/account"`,
    );
    await visit.check(
      "the account is deleted",
      `fetch("/_/gutentype/days").then((r) => r.status === 403)`,
    );
  };
}

async function signedOutByAddress(visit: Visit) {
  const { page } = visit;
  await arrive(visit);
  await visit.check(
    "the day is the account's",
    `${holds}.then((held) => held === "true,0,1")`,
  );
  // First a session that only ends: the day is put away and waits.
  await page.call("Network.clearBrowserCookies");
  await visit.goTo("/account");
  await visit.goTo("/profile");
  await visit.goTo("/account");
  await visit.check(
    "a session that ran out leaves the day here, unseen",
    `${holds}.then((held) => held === "false,1,0")`,
  );
  // The link of another site, or the address itself, with no session left to end.
  await linkElsewhere(visit);
  await visit.sees("You do not need an account to type");
  await delay(1000); // An erase would take a moment.
  await visit.goTo("/auth/logout");
  await visit.sees("You do not need an account to type");
  await delay(1000);
  await visit.goTo("/profile");
  await visit.check(
    "with no session to end, the sign-out address takes no day",
    `${holds}.then((held) => held === "false,1,0")`,
  );
  await signIn(visit, await visit.newToken!());
  await visit.goTo("/account");
  await visit.check(
    "signed in again, it is back",
    `${holds}.then((held) => held === "true,0,1")`,
  );
  await linkElsewhere(visit);
  await visit.sees("Signed in as");
  await visit.check(
    "a link on another site signs nobody out and takes no day",
    `${holds}.then((held) => held === "true,0,1")`,
  );
  // By hand, with a day the account never had: no page of the account's is open to send it.
  await visit.goTo("/robots.txt");
  await page.evaluate(typed([day(1, 25)]));
  await visit.goTo("/auth/logout");
  await visit.sees("You do not need an account to type");
  await delay(1000);
  await visit.goTo("/profile");
  await visit.check(
    "the sign-out address signs out and leaves both days here, unseen",
    `${holds}.then((held) => held === "false,2,0")`,
  );
  await signIn(visit, await visit.newToken!());
  await visit.goTo("/account");
  await visit.check(
    "signed in again, both are back",
    `${holds}.then((held) => held === "true,0,2")`,
  );
  // The button is the sign-out that erases, once the account has what it can take. A day from before the launch is
  // one it cannot, and not one the page asks about.
  await visit.pressButton("Sign out");
  await visit.sees("You do not need an account to type");
  await visit.check(
    "the Sign out button leaves none of the account's days here",
    `${holds}.then((held) => held === "false,0,0")`,
  );
  return async () => {
    await signIn(visit, await visit.newToken!());
    await page.evaluate(deleteAccount);
  };
}

export const accountFlows: readonly Flow[] = [
  {
    id: "account-out-of-date",
    address: "/account",
    reach:
      "Leave the account page open while the site is updated, so that it asks without what the server now wants, and press Delete account.",
    can: "Read that the page is out of date and that nothing was deleted, load it again, and delete the account.",
    proof:
      "The refused request is one without the account's name. The page says it is out of date and that the account was not deleted, and it was not; loaded again, Delete account deletes it.",
    fresh: true,
    signsIn: true,
    run: outOfDate,
  },
  {
    id: "account-sign-out-address",
    address: "/auth/logout",
    reach: "Signed in with a day typed, type the sign-out address by hand.",
    can: "End signed out, with the account's days still in the browser, unseen, and find them again after signing in.",
    proof:
      "After it the browser's database still has every day of the account, put away, one that was never sent included, and signing in brings them back; the Sign out button then leaves none. A link to it on another site signs nobody out and takes no day. A session that only runs out leaves the day there, also when a link on another site or the person then opens the sign-out address, and it is back after signing in.",
    fresh: true,
    signsIn: true,
    run: signedOutByAddress,
  },
];
