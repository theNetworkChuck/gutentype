import { setTimeout as delay } from "node:timers/promises";
import { accountHeader } from "@gutentype/content";
import { keysPath, namePath } from "@gutentype/engine";
import { deleteAccount, removeOldAccount, signIn } from "./challenge-sync.ts";
import { type Flow, type Visit } from "./flows.ts";
import { pictures } from "./front-flows.ts";

/* What leaves a signed-out browser (ISC-163), and the card and the name box on the account page (ISC-165, ISC-167). */

type Sent = {
  readonly method: string;
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: boolean;
};

/** Everything the page asks for, beacons and sockets included, with the headers the browser itself adds. */
export async function capture({ page }: Pick<Visit, "page">) {
  const sent = new Map<string, Sent>();
  const sockets: string[] = [];
  const stop = page.listen(({ method, params }) => {
    if (method === "Network.requestWillBeSent") {
      const { request, requestId } = params;
      sent.set(`${requestId} ${request.url}`, {
        method: request.method,
        url: request.url,
        headers: { ...request.headers },
        body: request.hasPostData === true || request.postData != null,
      });
    } else if (method === "Network.requestWillBeSentExtraInfo") {
      // Its own entry: it can come before the request it belongs to, and a redirect sends another under the same id.
      sent.set(`${params.requestId} extra ${sent.size}`, {
        method: "",
        url: "",
        headers: params.headers,
        body: false,
      });
    } else if (method === "Network.webSocketCreated") {
      sockets.push(params.url);
    }
  });
  await page.call("Network.enable");
  return { sent, sockets, stop };
}

/** What is wrong with a request for a browser that must say nothing about its person's typing; null when nothing is. */
export function telling(
  { method, url, headers, body }: Sent,
  origin: string,
): string | null {
  const named = Object.entries(headers).filter(([name, value]) => {
    const lower = name.toLowerCase();
    return (
      lower === accountHeader.toLowerCase() ||
      lower === "authorization" ||
      // The look a person chose is the one cookie of a signed-out browser.
      (lower === "cookie" &&
        value.split(";").some((cookie) => !/^\s*prefs=/.test(cookie)))
    );
  });
  if (named.length > 0) return `sends ${named.map(([name]) => name).join()}`;
  if (url === "" || url.startsWith("data:") || url.startsWith("blob:")) {
    return null;
  }
  const { origin: to, pathname, search } = new URL(url);
  if (to !== origin) return "goes to another site";
  if (body) return "has a body";
  if (method === "POST" && /^\/_\/count\/[a-z0-9-]+$/.test(pathname)) {
    return search === "" ? null : "adds to the counter ping";
  }
  if (method !== "GET") return `is a ${method}`;
  if (pathname.startsWith("/_/") && search !== "") return "carries a query";
  if (/^\/_\/gutentype\/(keys|score|name|days|read)\b/.test(pathname)) {
    return "asks for an account's records";
  }
  return null;
}

async function signedOut(visit: Visit) {
  const { page } = visit;
  const { sent, sockets, stop } = await capture(visit);
  try {
    await visit.goTo("/read/john/1");
    for (const verse of [1, 2]) {
      await visit.check(
        `verse ${verse} is next`,
        `document.querySelector("[data-gt-active-verse]")?.dataset.gtActiveVerse === "${verse}"`,
      );
      const keys = await visit.keys();
      await visit.startTyping();
      await visit.typeKeys(keys);
    }
    await visit.check(
      "both verses are typed",
      `document.querySelectorAll('[data-gt-state="typed"]').length === 2`,
    );
    await visit.learn();
    await visit.startTyping();
    await visit.typeKeys((await visit.keys()).slice(0, 12));
    for (const path of ["/profile", "/account", "/", "/leaderboard"]) {
      await visit.goTo(path);
    }
    await visit.sees("Leaderboard");
    // One the page would send as it is left.
    await page.evaluate(`window.dispatchEvent(new Event("pagehide"))`);
    await delay(500);
  } finally {
    stop();
  }
  const { origin } = new URL(visit.origin);
  const requests = [...sent.values()];
  const paths = requests
    .filter(({ url }) => url.startsWith("http"))
    .map(({ url }) => new URL(url).pathname);
  // The capture itself works: it saw each page.
  for (const path of ["/read/john/1", "/profile", "/leaderboard"]) {
    if (!paths.includes(path)) throw new Error(`The capture missed ${path}`);
  }
  if (!requests.some(({ url }) => url === "")) {
    throw new Error("The capture saw no header the browser adds");
  }
  const wrong = requests.flatMap((request) => {
    const why = telling(request, origin);
    return why == null ? [] : [`${request.method} ${request.url} ${why}`];
  });
  if (wrong.length > 0 || sockets.length > 0) {
    throw new Error(`Not so: ${[...wrong, ...sockets].join("; ")}`);
  }
}

const card = `document.querySelector('[data-gt="keys-sentence"]')`;
const refusal =
  "That name has a word that is not allowed on the leaderboard. Choose another name.";

async function keystrokesAndName(visit: Visit, out: string) {
  const { page } = visit;
  await removeOldAccount(visit);
  await signIn(visit, await visit.newToken!());
  await visit.goTo("/account");
  await visit.sees(
    "every key you press in Read, with its timing and whether it was right",
    "Your keystrokes in Read are not sent until then either",
  );
  await visit.check("one card asks, not two", `${card} == null`);

  // The mark an account has that agreed to the older sentence in this browser.
  await page.evaluate(
    `localStorage.setItem("gutentype.days-agreed." + __PAGE_DATA__.user.id, "1")`,
  );
  const { sent, stop } = await capture(visit);
  try {
    await visit.goTo("/account");
    await visit.sees(
      "Keep your keystrokes with your account",
      "Key timing like this can identify a person.",
      "Until you agree, they stay in this browser and your score is not ranked.",
    );
    await visit.check(
      "no name is asked for yet",
      `document.querySelector('[data-gt="leaderboard-name"]') == null`,
    );
    await pictures(visit, out, "account-keystrokes-ask");
    const asked = [...sent.values()].filter(({ url }) =>
      url.includes(keysPath),
    );
    if (asked.length === 0) throw new Error("The capture saw no question");
    if (asked.some(({ method, body }) => method !== "GET" || body)) {
      throw new Error("Not so: no keystroke is sent yet");
    }
  } finally {
    stop();
  }
  await visit.pressButton("I agree");
  await visit.check("the card is gone", `${card} == null`);
  await visit.goTo("/account");
  await visit.sees(
    "Every key you press in Read is kept too",
    "Your name on the leaderboard",
  );
  await visit.check("it is not asked again", `${card} == null`);

  // The server's own refusal, whatever its list of words is.
  const refuse = page.listen(({ method, params }) => {
    if (method !== "Fetch.requestPaused") return;
    page
      .call("Fetch.fulfillRequest", {
        requestId: params.requestId,
        responseCode: 400,
        responseHeaders: [{ name: "Content-Type", value: "application/json" }],
        body: Buffer.from(JSON.stringify({ reason: refusal })).toString(
          "base64",
        ),
      })
      .catch(() => {});
  });
  await page.call("Fetch.enable", {
    patterns: [{ urlPattern: visit.url(namePath) }],
  });
  const field = `document.querySelector('[data-gt="leaderboard-name"] input')`;
  try {
    await visit.check("the name starts empty", `${field}.value === ""`);
    await page.click(field);
    await visit.typeKeys([..."Paper Boat"]);
    await visit.pressButton("Use this name");
    await visit.sees(refusal);
    await visit.check(
      "the field says it is wrong and what was typed is still there",
      `${field}.getAttribute("aria-invalid") === "true" && ${field}.value === "Paper Boat"`,
    );
    await pictures(visit, out, "account-name-refused");
  } finally {
    refuse();
    await page.call("Fetch.disable");
  }
  await visit.pressButton("Use this name");
  await visit.sees("Paper Boat", "See the leaderboard", "Change name");
  await visit.check("the refusal is gone", `!document.querySelector("form")`);
  await pictures(visit, out, "account-name-set");
  return async () => {
    const status = await page.evaluate(deleteAccount);
    if (status >= 300) throw new Error(`Not so: deleted (${status})`);
  };
}

export const keysSyncFlows: readonly Flow[] = [
  {
    id: "signed-out-capture",
    address: "/leaderboard",
    reach:
      "Signed out, type two verses in Read, type in Learn, then open Profile, Account, the front page and the leaderboard.",
    can: "Do all of that without the site hearing how you type.",
    proof:
      "Every request the browser makes on the way is captured. None has a body, an account, a session cookie or a query on an API address, none goes to another site, none asks for an account's records, and nothing but the anonymous counter pings is posted.",
    fresh: true,
    run: signedOut,
  },
  {
    id: "account-keystrokes",
    address: "/account",
    reach:
      "Sign in with an account that agreed before the sentence named keystrokes.",
    can: "Read what would be kept, agree, and choose a name for the leaderboard.",
    proof:
      "No keystroke is sent before I agree is pressed, and the card does not come back after it. The name starts empty, a refused one shows the server's reason with the name still in the field, and an accepted one is shown. All of it in Night, Kraft and grayscale.",
    fresh: true,
    signsIn: true,
    run: keystrokesAndName,
  },
];
