/*
 * The email door (GitHub #3). ISC-124: it is drawn only when the server can send mail.
 * ISC-125, ISC-144: a failed send offers Google only when set up, and the server's raw error never reaches the
 * page. ISC-132: the whole site sends a set number of sign-in emails a day, counted in the counter table.
 * The account page here asks the real server; only the mailer is pretended.
 */
import "@keybr/test-env-browser";
import { deepEqual, equal, match, ok } from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { Application } from "@fastr/core";
import { fakeAdapter } from "@fastr/fetch";
import { daysStore } from "@gutentype/challenge";
import { type SignInDoors, signInDoorsPath } from "@gutentype/content";
import {
  type AccountService,
  accountService,
  AccountView,
} from "@gutentype/pages";
import { TestProviders } from "@gutentype/pages/lib/providers.test-helper.tsx";
import {
  bumpCounter,
  counterTable,
  dayOf,
  hashedCount,
  mailCounter,
  mailPerDay,
  signInAttemptTable,
  takeDailyMail,
  takeMail,
} from "@gutentype/server";
import { DataDir } from "@keybr/config";
import { User, UserLoginRequest } from "@keybr/database";
import {
  act,
  cleanup,
  fireEvent,
  render,
  waitFor,
} from "@testing-library/react";
import { Model } from "objection";
import { createElement } from "react";
import {
  adultSignIn,
  bornYearsAgo,
  kMain,
  startApp,
  TestContext,
  tokenFromText,
} from "./server-harness.ts";

const settings = {
  MAIL_ACCOUNT: "test-account",
  MAIL_KEY: "test",
  MAIL_FROM_ADDRESS: "signin@example.com",
};
const context = new TestContext();
const sendMail = context.mailer.sendMail;

beforeEach(() => {
  Object.assign(process.env, settings, { MAIL_FROM_NAME: "Gutentype" });
  context.mailer.sendMail = sendMail;
  context.mailer.dump();
});

afterEach(() => {
  cleanup();
  fakeAdapter.reset();
});

const app = () => startApp(context.get(Application, kMain));

const ask = (email = "reader@example.com") =>
  app().POST("/auth/login/register-email").send(adultSignIn(email));

async function answer(email: string) {
  const response = await ask(email);
  return {
    status: response.status,
    type: response.headers.get("Content-Type"),
    body: await response.body.text(),
  };
}

// Compare what one request does, including which daily counters moved. Only the link token is random.
async function outcome(email: string) {
  const knex = Model.knex();
  const counters = async () => {
    const rows: { name: string; count: number }[] = await knex(counterTable)
      .where({ day: dayOf(Date.now()) })
      .orderBy("name");
    return new Map(rows.map(({ name, count }) => [name, Number(count)]));
  };
  const before = await counters();
  const attempts = await knex(signInAttemptTable).select();
  context.mailer.dump();
  const response = await answer(email);
  const mail = context.mailer.dump().map(({ text = "", ...message }) => ({
    ...message,
    text: text.replace(tokenFromText(text), "<token>"),
  }));
  const after = await knex(signInAttemptTable).select();
  equal(after.length, attempts.length + 1);
  const changes = [...(await counters())]
    .map(([name, count]) => [name, count - (before.get(name) ?? 0)] as const)
    .filter(([, delta]) => delta !== 0);
  return { response, mail, changes };
}

// Success echoes the address. Use exactly the same input on either side of account creation.
async function sameAnswer(
  email: string,
  { sends, dailyHashes }: { sends: number; dailyHashes: number },
) {
  const first = await outcome(email);
  await User.login(email);
  deepEqual(await outcome(email), first);
  deepEqual(
    first.mail.map(({ to }) => to),
    Array(sends).fill(email),
  );
  const hashes = first.changes.filter(([name]) => name.startsWith(hashedCount));
  const totals = first.changes.filter(
    ([name]) => !name.startsWith(hashedCount),
  );
  deepEqual(
    hashes.map(([, delta]) => delta),
    Array(dailyHashes).fill(1),
  );
  deepEqual(totals, sends ? [[mailCounter, 1]] : []);
  return first.response;
}

const sentToday = async () =>
  (
    await Model.knex()("gutentype_counter").where({
      name: mailCounter,
      day: dayOf(Date.now()),
    })
  ).map(({ count }: { count: number }) => Number(count));

async function serverDoors() {
  const response = await app().GET(signInDoorsPath).send();
  return await response.body.json<SignInDoors>();
}

/** The account page past the birth year, accepting consent when offered. */
async function openDoors(read: AccountService["emailDoor"] = serverDoors) {
  const { promise: answered, resolve: answer } = Promise.withResolvers<void>();
  const service: AccountService = {
    emailDoor: async (...args) => {
      try {
        return await read(...args);
      } finally {
        setTimeout(answer); // Once the page has the answer or the failure.
      }
    },
    registerEmail: async (body) => {
      const response = await app()
        .POST("/auth/login/register-email")
        .send(body);
      if (response.status !== 200) {
        const { error } = await response.body.json<any>();
        throw Object.assign(new Error(error.message), {
          status: response.status,
        });
      }
    },
    goTo: () => {},
    deleteAccount: async () => {},
    confirm: () => false,
    syncReadProgress: async () => {},
    days: daysStore, // Signed out, the page does not touch it.
    forgetDays: () => {},
    keys: accountService.keys, // Nor these two.
    names: accountService.names,
  };
  const r = render(
    // eslint-disable-next-line react/no-children-prop -- the helper's type asks for it as a prop
    createElement(TestProviders, {
      path: "/account",
      children: createElement(AccountView, { service }),
    }),
  );
  await act(() => answered); // The page asks the server while the person types a birth year.
  fireEvent.change(r.getByRole("textbox", { name: "Birth year" }), {
    target: { value: String(bornYearsAgo(30)) },
  });
  fireEvent.click(r.getByRole("button", { name: "Continue" }));
  const consent = r.queryByRole("checkbox", { name: /I agree/ });
  if (consent) fireEvent.click(consent);
  return r;
}

async function askOnPage(r: Awaited<ReturnType<typeof openDoors>>) {
  fireEvent.change(r.getByRole("textbox", { name: "Email" }), {
    target: { value: "reader@example.com" },
  });
  fireEvent.click(r.getByRole("button", { name: /sign-in link/ }));
  await waitFor(
    () => {
      ok(
        r.queryByRole("alert") != null ||
          /We sent/.test(r.container.textContent!),
      );
    },
    { timeout: 10_000 },
  );
}

test("with the mail settings empty there is no email form, and Google stays", async () => {
  for (const name of Object.keys(settings)) process.env[name] = "";
  const r = await openDoors();
  // Not `equal(…, null)`: a failure would print the element, and with it the whole DOM.
  ok(r.queryByRole("textbox", { name: "Email" }) == null);
  ok(r.queryByRole("button", { name: /sign-in link/ }) == null);
  ok(r.getByRole("button", { name: "Continue with Google" }));
});

test("the three required settings open both doors even without a sender name", async () => {
  delete process.env.MAIL_FROM_NAME;
  const r = await openDoors();
  ok(r.getByRole("textbox", { name: "Email" }));
  ok(r.getByRole("button", { name: "Continue with Google" }));
  await askOnPage(r);
  match(r.container.textContent!, /We sent a sign-in link to/);
  equal(context.mailer.dump().length, 1);
});

for (const name of Object.keys(settings)) {
  test(`without ${name} the server says it sends no mail, and sends none`, async () => {
    for (const value of ["", " ", undefined]) {
      if (value == null) delete process.env[name];
      else process.env[name] = value;
      const doors = await app().GET(signInDoorsPath).send();
      deepEqual(await doors.body.json(), { email: false, google: true });
      equal((await ask()).status, 503);
    }
    equal(context.mailer.dump().length, 0);
    deepEqual(await UserLoginRequest.query(), []);
    deepEqual(await sentToday(), []);
  });
}

test("with mail off an address with an account and one without get the same refusal, and nothing is stored, sent or counted", async () => {
  await User.login("member@example.com");
  for (const name of Object.keys(settings)) process.env[name] = "";
  const stored = async () => {
    const knex = Model.knex();
    const tables = await knex("sqlite_master").where({ type: "table" });
    return Object.fromEntries(
      await Promise.all(
        tables.map(async ({ name }: { name: string }) => [
          name,
          await knex(name).select(),
        ]),
      ),
    );
  };
  const before = await stored();
  ok(before["gutentype_counter"] != null);
  ok(before["gutentype_sign_in_attempt"] != null);
  // More often than any limit allows: each answer is still the first one.
  for (let i = 0; i < 12; i++) {
    const member = await answer("member@example.com");
    equal(member.status, 503);
    match(member.body, /The email could not be sent\./);
    deepEqual(await answer("stranger@example.com"), member);
  }
  equal(context.mailer.dump().length, 0);
  deepEqual(await UserLoginRequest.query(), []);
  deepEqual(await stored(), before);

  const r = await openDoors();
  ok(r.queryByRole("textbox", { name: "Email" }) == null);
  ok(r.container.querySelector("form") == null);
  ok(r.queryByRole("button", { name: /sign-in link/ }) == null);
});

test("ISC-144: with both options off the server and page give the same way back to typing", async () => {
  await withGoogle(false, async () => {
    process.env.MAIL_KEY = "";
    deepEqual(await serverDoors(), { email: false, google: false });
    const r = await openDoors();
    const message =
      "Signing in is off right now. You can keep typing without an account.";
    ok(r.getByText(message));
    ok((await refusedLink("a".repeat(43))).includes(message));
    ok(r.queryByRole("checkbox") == null);
    ok(r.queryByRole("button") == null);
    equal(
      r.getByRole("link", { name: "Keep typing" }).getAttribute("href"),
      "/",
    );
  });
});

test("ISC-144: with Google off a failed send offers only a retry", async () => {
  await withGoogle(false, async () => {
    deepEqual(await serverDoors(), { email: true, google: false });
    context.mailer.sendMail = async () => {
      throw new Error("Delivery failed");
    };
    const r = await openDoors();
    ok(r.queryByRole("button", { name: /Google/i }) == null);
    await askOnPage(r);
    equal(
      r.getByRole("alert").textContent,
      "The email could not be sent. Try again later.",
    );
  });
});

for (const google of [undefined, "false", "true", null]) {
  test(`ISC-144: google=${JSON.stringify(google)} keeps the button but promises nothing on a failed send`, async () => {
    fakeAdapter.on.GET(signInDoorsPath).replyWith({ email: true, google });
    context.mailer.sendMail = async () => {
      throw new Error("Delivery failed");
    };
    const r = await openDoors(accountService.emailDoor);
    ok(r.getByRole("button", { name: "Continue with Google" }));
    await askOnPage(r);
    equal(
      r.getByRole("alert").textContent,
      "The email could not be sent. Try again later.",
    );
  });
}

test("ISC-144: a rejected availability request keeps Google without claiming both options are off", async () => {
  fakeAdapter.on.GET(signInDoorsPath).throwError(new Error("offline"));
  const r = await openDoors(accountService.emailDoor);
  ok(r.getByRole("button", { name: "Continue with Google" }));
  ok(r.queryByRole("textbox", { name: "Email" }) == null);
  ok(r.queryByRole("alert") == null);
  ok(!/Signing in is off|offline/.test(r.container.textContent!));
});

test("a failed send says so in plain words, offers Google and shows nothing of the error", async () => {
  deepEqual(await serverDoors(), { email: true, google: true });
  context.mailer.sendMail = async () => {
    throw new Error("Unable to send email: 401 Unauthorized");
  };
  const r = await openDoors();
  await askOnPage(r);
  const text = r.getByRole("alert").textContent!;
  match(text, /The email could not be sent/);
  match(text, /Google/);
  ok(r.getByRole("button", { name: "Continue with Google" }));
  ok(!/[{}]|401|503|Unauthorized/.test(r.container.textContent!));

  const response = await ask("other@example.com");
  equal(response.status, 503);
  ok(!/401|Unauthorized/.test(await response.body.text()));
});

test("a failed send is logged in fixed words, without the error or the address it was for", async () => {
  context.mailer.sendMail = async () => {
    throw new Error("400 'to' some.reader@example.com is not valid");
  };
  const lines: unknown[] = [];
  const names = ["debug", "info", "warn", "error"] as const;
  const mocks = names.map((name) =>
    mock.method(console, name, (line: unknown) => void lines.push(line)),
  );
  try {
    equal((await ask("Some.Reader@example.com")).status, 503);
  } finally {
    for (const m of mocks) m.mock.restore();
  }
  const text = lines.join("\n");
  match(text, /A sign-in email was not sent/);
  ok(!/not valid/.test(text), text);
  ok(!/some\.reader|example\.com|@example/i.test(text), text);
});

test("before any limit the same address gets the same answer and mail with or without an account", async () => {
  const email = "reader@example.com";
  const response = await sameAnswer(email, { sends: 1, dailyHashes: 2 });
  equal(response.status, 200);
  deepEqual(JSON.parse(response.body), { email });
  deepEqual(await sentToday(), [2]);
});

// Recreate a busy day through the limiter so that all of its counters reflect those requests.
async function busyDay() {
  const dataDir = context.get(DataDir);
  for (let i = 0; i < 60; i++) {
    equal(
      await takeMail(
        dataDir,
        `other${i}@example.com`,
        `192.0.2.${(i % 6) + 1}`,
      ),
      null,
    );
  }
  deepEqual(await sentToday(), [60]);
}

test("after 89 sends either address takes the last slot and the next request gets the same refusal", async () => {
  const email = "reader@example.com";
  const run = async () => {
    await busyDay();
    for (let i = 60; i < 89; i++) equal(await takeDailyMail(), true);
    deepEqual(await sentToday(), [89]);
    const last = await outcome(email);
    const next = await outcome("next@example.com");
    return { last, next, total: await sentToday() };
  };
  const without = await run();
  await Model.knex()(counterTable).delete();
  await Model.knex()(signInAttemptTable).delete();
  await UserLoginRequest.query().delete();
  await User.login(email);
  deepEqual(await run(), without);
  equal(without.last.response.status, 200);
  deepEqual(
    without.last.mail.map(({ to }) => to),
    [email],
  );
  equal(without.next.response.status, 503);
  match(without.next.response.body, /on this site today/);
  deepEqual(without.next.mail, []);
  deepEqual(without.total, [90]);
});

test("a mail outage costs both addresses one send and returns the same failure", async () => {
  await busyDay();
  context.mailer.sendMail = async (message) => {
    await sendMail.call(context.mailer, message);
    throw new Error("Delivery failed");
  };
  const failure = await sameAnswer("reader@example.com", {
    sends: 1,
    dailyHashes: 2,
  });
  equal(failure.status, 503);
  match(failure.body, /The email could not be sent/);
  deepEqual(await sentToday(), [62]);
});

test("both requests wait for delivery without looking up an account", async (t) => {
  await busyDay();
  await User.login("member@example.com");
  const lookup = t.mock.method(User, "query");
  for (const email of ["reader@example.com", "member@example.com"]) {
    const started = Promise.withResolvers<string>();
    const delivery = Promise.withResolvers<void>();
    context.mailer.sendMail = async ({ to }) => {
      started.resolve(to);
      await delivery.promise;
    };
    const response = answer(email);
    try {
      equal(await Promise.race([started.promise, response]), email);
      // Give the server a chance to answer while the mailer is still pending.
      equal(await Promise.race([setImmediate(), response]), undefined);
    } finally {
      delivery.resolve();
    }
    equal((await response).status, 200);
  }
  equal(lookup.mock.callCount(), 0);
});

test("the daily cap gives the same refusal with or without an account and says when it opens again", async () => {
  await Model.knex()("gutentype_counter").insert({
    name: mailCounter,
    day: dayOf(Date.now()),
    count: mailPerDay - 1,
  });
  equal((await ask("last@example.com")).status, 200);
  deepEqual(await sentToday(), [mailPerDay]);
  equal(context.mailer.dump().length, 1);

  const refusal = await sameAnswer("reader@example.com", {
    sends: 0,
    dailyHashes: 2,
  });
  equal(refusal.status, 503);
  match(refusal.body, /on this site today/);
  const r = await openDoors();
  await askOnPage(r);
  match(
    r.getByRole("alert").textContent!,
    /^Too many sign-in emails were asked for on this site today\. You can ask for one again after midnight UTC, which is \d+:\d\d.* for you\./,
  );
  equal(context.mailer.dump().length, 0);
  deepEqual(await sentToday(), [mailPerDay]);
  equal((await UserLoginRequest.query()).length, 1); // Only the one that was sent.
});

test("the cap is 90 a day, holds under a race, and starts again the next day", async () => {
  equal(mailPerDay, 90);
  const now = Date.UTC(2026, 0, 1, 23, 59);
  const taken = await Promise.all(
    Array.from({ length: mailPerDay + 10 }, () => takeDailyMail({ now })),
  );
  equal(taken.filter(Boolean).length, mailPerDay);
  equal(await takeDailyMail({ now }), false);
  equal(await takeDailyMail({ now: now + 60_000 }), true);
});

test("nobody can use the cap up through the public counter", async () => {
  await bumpCounter(mailCounter);
  equal((await app().POST(`/_/count/${mailCounter}`).send()).status, 204);
  deepEqual(await sentToday(), []);
});

test("hourly refusals count against the network but not the site's daily sends", async () => {
  for (let i = 0; i < 3; i++) equal((await ask()).status, 200);
  const hourly = await sameAnswer("reader@example.com", {
    sends: 0,
    dailyHashes: 1,
  });
  equal(hourly.status, 429);
  deepEqual(await sentToday(), [3]);
  for (let i = 0; i < 5; i++) {
    equal((await ask(`other${i}@example.com`)).status, 200);
  }
  const refusal = await answer("next@example.com");
  equal(refusal.status, 503);
  match(refusal.body, /from this network today/);
  deepEqual(await sentToday(), [8]);
});

test("the hourly network limit gives the same refusal with or without an account", async () => {
  for (let i = 0; i < 20; i++) {
    equal((await ask(`reader${i}@example.com`)).status, i < 10 ? 200 : 503);
  }
  const hourly = await sameAnswer("reader@example.com", {
    sends: 0,
    dailyHashes: 0,
  });
  equal(hourly.status, 429);
  deepEqual(await sentToday(), [10]);
});

const google = {
  AUTH_GOOGLE_CLIENT_ID: "id",
  AUTH_GOOGLE_CLIENT_SECRET: "secret",
};

/** Runs with Google set up on this server, or not, and puts the settings back. */
async function withGoogle(on: boolean, run: () => Promise<void>) {
  const before = { ...process.env };
  for (const [name, value] of Object.entries(google)) {
    process.env[name] = on ? value : "";
  }
  try {
    await run();
  } finally {
    for (const name of Object.keys(google)) {
      if (before[name] == null) delete process.env[name];
      else process.env[name] = before[name];
    }
  }
}

async function refusedLink(token: string) {
  const request = app();
  const path = `/login/${token}`;
  equal((await request.GET(path).send()).status, 200);
  const response = await request
    .POST(path)
    .header("Sec-Fetch-Site", "same-origin")
    .header("Accept", "text/html")
    .send();
  equal(response.status, 403);
  const text = await response.body.text();
  match(
    text,
    /This sign-in link was already used, was replaced by a newer one, or is more than 15 minutes old\./,
  );
  return text;
}

for (const fails of [false, true]) {
  test(`the first link explains replacement when the second send ${fails ? "fails" : "succeeds"}`, async () => {
    equal((await ask()).status, 200);
    const [first] = context.mailer.dump();
    if (fails) {
      context.mailer.sendMail = async () => {
        throw new Error("Delivery failed");
      };
    }
    equal((await ask()).status, fails ? 503 : 200);
    const text = await refusedLink(tokenFromText(first.text!));
    match(text, /enter your email again to get a new link/i);
  });
}

test("a link that is no good names only a door this server has: the email form, or Google, or none", async () => {
  const press = async () => {
    const text = await refusedLink("a".repeat(43));
    return {
      email: /enter your email again to get a new link/i.test(text),
      google: /google/i.test(text),
      none: /Signing in is off right now/.test(text),
    };
  };
  for (const on of [true, false]) {
    await withGoogle(on, async () => {
      process.env.MAIL_KEY = settings.MAIL_KEY;
      deepEqual(await press(), { email: true, google: false, none: false });
      process.env.MAIL_KEY = "";
      deepEqual(await press(), { email: false, google: on, none: !on });
    });
  }
});

for (const on of [true, false]) {
  test(`past a limit the page says whose, when it opens again, and Google ${on ? "when it is on" : "not when it is off"}`, async () => {
    await withGoogle(on, async () => {
      // The network's share is the same for every address.
      for (let i = 0; i < 10; i++) {
        equal((await ask(`new${i}@example.com`)).status, 200);
      }
      const refusal = await sameAnswer("reader@example.com", {
        sends: 0,
        dailyHashes: 0,
      });
      equal(refusal.status, 503);
      match(refusal.body, /from this network today/);
      const r = await openDoors();
      await askOnPage(r);
      const network = r.getByRole("alert").textContent!;
      match(
        network,
        /^Too many sign-in emails were asked for from this network today\./,
      );
      match(network, /after midnight UTC/);
      equal(/Continue with Google works now/.test(network), on);
      deepEqual(await sentToday(), [10]);
    });
  });
}

test("the sixth request to one address gets the same refusal with or without an account", async () => {
  for (let i = 0; i < 5; i++) {
    // Clear the hourly limit as an hour passing would.
    await Model.knex()("gutentype_sign_in_attempt").delete();
    equal((await ask()).status, 200);
  }
  await Model.knex()("gutentype_sign_in_attempt").delete();
  equal(context.mailer.dump().length, 5);
  const refusal = await sameAnswer("reader@example.com", {
    sends: 0,
    dailyHashes: 1,
  });
  equal(refusal.status, 503);
  match(refusal.body, /to this address today/);
  const r = await openDoors();
  await askOnPage(r);
  match(
    r.getByRole("alert").textContent!,
    /^Too many sign-in emails were asked for to this address today\./,
  );
  deepEqual(await sentToday(), [5]);
  equal(context.mailer.dump().length, 0);
});
