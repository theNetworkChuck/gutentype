/*
 * No log line carries a sign-in link or a session cookie. Keybr's error handler logs the address and every header of a
 * request that failed, so each test makes one fail and reads what the server wrote.
 */
import { equal, match, ok } from "node:assert/strict";
import { mock, test } from "node:test";
import { Application } from "@fastr/core";
import { type SessionOptions, type Store } from "@fastr/middleware-session";
import { createLoginToken, hideSecrets } from "@gutentype/server";
import { Logger } from "@keybr/logger";
import { kMain, startApp, TestContext } from "./server-harness.ts";

const context = new TestContext();

/** What the server logs while this runs. */
async function logged(run: () => unknown): Promise<string> {
  const lines: unknown[] = [];
  const names = ["debug", "info", "warn", "error"] as const;
  const mocks = names.map((name) =>
    mock.method(console, name, (line: unknown) => void lines.push(line)),
  );
  try {
    await run();
  } finally {
    for (const m of mocks) m.mock.restore();
  }
  return lines.join("\n");
}

test("a live link whose session cannot be saved leaves neither the link nor the cookie in the log", async () => {
  const store = context.get<SessionOptions>("sessionOptions").store as Store;
  const { store: save } = store;
  const token = await createLoginToken("reader@example.com");
  const path = "/data/sessions/Se/cretSessionId12345";
  store.store = async () => {
    throw Object.assign(new Error(`Unable to lock file: "${path}"`), { path });
  };
  try {
    const text = await logged(async () => {
      const response = await startApp(context.get(Application, kMain))
        .GET(`/login/${token}?page=0123456789abcdef`)
        .header("Cookie", "prefs=x; session=CookieSessionId12345")
        .header("Accept", "text/html")
        .send();
      equal(response.status, 500);
    });
    match(text, /Server error/);
    match(text, /Unable to lock file/);
    match(text, /accept: .*text\/html/); // The rest of the request is still there to work with.
    ok(!text.includes(token), "the link");
    ok(!text.includes("0123456789abcdef"), "the proof");
    ok(!text.includes("CookieSessionId12345"), "the cookie");
    ok(!text.includes("cretSessionId12345"), "the session file");
  } finally {
    store.store = save;
  }
});

test("other lines are written as before", async () => {
  const text = await logged(() => {
    Logger.warn(
      new Error("Boom"),
      "Path %s, %d times",
      "/auth/login/register-email",
      3,
      { method: "GET", url: "/account?x=1" },
    );
  });
  match(text, /WARN.*Path \/auth\/login\/register-email, 3 times/);
  match(text, /method: .*GET/);
  match(text, /url: .*\/account\?x=1/);
  match(text, /Error: Boom\n\s+at /);
});

test("a cookie is hidden in any quotes, with or without color", () => {
  const color = "\u001b[32m";
  for (const line of [
    `cookie: 'session=Secret1'`,
    `cookie: "a='b'; session=Secret1"`,
    `cookie: ${color}'session=Secret1'\u001b[39m`,
    `'set-cookie': 'session=Secret1; Path=/'`,
    `Cookie: 'a=\\'b; session=Secret1'`,
    `'x-gutentype-account': 'Secret1'`,
  ]) {
    const shown = hideSecrets(line);
    ok(!shown.includes("Secret1"), shown);
    match(shown, /\[hidden\]/);
  }
});
