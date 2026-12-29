/*
 * ISC-21 (two doors), ISC-51 (no password field), ISC-56 (the consent sentence first), ISC-57 (form side: birth
 * year first, under 13 continues without an account), ISC-63 (nothing is sent before consent), ISC-24 (the delete
 * control exists), the one first-sign-in Read sync, and ISC-131 (no day is sent before the sentence is agreed to).
 */
import { afterEach, mock, test } from "node:test";
import { fakeAdapter, FakeHttpResponse } from "@fastr/fetch";
import {
  type Agreement,
  browserAgreement,
  type DayRecord,
  daysAgreement,
  DaysStore,
  type DaysStoreOptions,
  goalCopy,
  IdbDays,
} from "@gutentype/challenge";
import {
  mailLimitText,
  type SignInDoors,
  signInDoorsPath,
} from "@gutentype/content";
import { type UserDetails } from "@keybr/pages-shared";
import {
  act,
  fireEvent,
  render,
  type RenderResult,
} from "@testing-library/react";
import {
  deepEqual,
  equal,
  isFalse,
  isNotNull,
  isNull,
  isTrue,
  rejects,
} from "rich-assert";
import {
  type AccountService,
  accountService,
  AccountView,
  consentSentence,
  notDeleted,
  signInErrorText,
} from "./index.ts";
import { TestProviders } from "./providers.test-helper.tsx";

// No day before the launch is ever sent.
mock.timers.enable({ apis: ["Date"], now: Date.parse("2027-03-01T12:00:00Z") });

const open: DaysStore[] = [];
afterEach(() => {
  for (const store of open.splice(0)) store.close();
});

/** The days of a signed-in person, with a stand-in for the account. */
function fakeDays(
  agreement: Agreement,
  calls: string[],
  server: { down: boolean; session: string },
  options: DaysStoreOptions,
) {
  const kept: DayRecord[] = [];
  const store = new DaysStore({
    local: new IdbDays(new IDBFactory()),
    remote: {
      get: async (id) =>
        server.down ? null : id === server.session ? [...kept] : "refused",
      put: async (id, days) => {
        if (server.down) return null;
        if (id !== server.session) return "refused";
        calls.push(`putDays ${days.length}`);
        kept.push(...days);
        return days;
      },
    },
    agreement,
    account: () => ({ id: "u1", goal: 30 }),
    sendEveryMs: 1,
    ...options,
  });
  open.push(store);
  return store;
}

function fakeService({
  agreed = true,
  ...options
}: { agreed?: boolean } & DaysStoreOptions = {}) {
  const agreement = browserAgreement(
    () => null,
    () => null,
  );
  const server = { down: false, session: "u1" };
  if (agreed) agreement.give("u1");
  const calls: string[] = [];
  const bodies: unknown[] = [];
  const service: AccountService = {
    emailDoor: async () => ({ email: true, google: true }),
    registerEmail: async (body) => {
      calls.push("registerEmail");
      bodies.push(body);
    },
    goTo: (url) => {
      calls.push(`goTo ${url}`);
    },
    deleteAccount: async (id) => {
      if (id !== server.session) throw { status: 409 };
      calls.push(`deleteAccount ${id}`);
    },
    confirm: () => true,
    syncReadProgress: async () => {
      calls.push("syncReadProgress");
    },
    days: fakeDays(agreement, calls, server, options),
    forgetDays: (id) => {
      calls.push(`forgetDays ${id}`);
    },
  };
  return { service, calls, bodies, server };
}

async function renderSignedOut(service: AccountService) {
  const r = render(
    <TestProviders path="/account">
      <AccountView service={service} thisYear={2026} />
    </TestProviders>,
  );
  await act(async () => {}); // The server's word on the sign-in options.
  return r;
}

function enterBirthYear(r: RenderResult, year: string) {
  fireEvent.change(r.getByRole("textbox", { name: "Birth year" }), {
    target: { value: year },
  });
  fireEvent.click(r.getByRole("button", { name: "Continue" }));
}

function doors(r: RenderResult) {
  return r
    .queryAllByRole("button")
    .filter((b) => /google|sign-in link/i.test(b.textContent ?? ""));
}

test("birth year comes first, before any door", async () => {
  const { service, calls } = fakeService();
  const r = await renderSignedOut(service);
  isNotNull(r.queryByRole("textbox", { name: "Birth year" }));
  isNull(r.queryByRole("textbox", { name: "Email" }));
  equal(doors(r).length, 0);
  isNull(r.container.querySelector("input[type=password]"));
  deepEqual(calls, []);
  r.unmount();
});

test("under 13 continues without an account: no form, no door, a way back to typing", async () => {
  const { service, calls } = fakeService();
  const r = await renderSignedOut(service);
  enterBirthYear(r, "2015");
  equal(r.container.querySelectorAll("input").length, 0);
  isNotNull(
    r.queryByText(/the verses and days typed here go to their account/),
  );
  equal(doors(r).length, 0);
  // The front page has both ways on: Continue at the next verse, and Learn.
  equal(r.getByRole("link", { name: "Keep typing" }).getAttribute("href"), "/");
  deepEqual(calls, []);
  r.unmount();
});

test("a year that is not a year is asked again", async () => {
  const { service } = fakeService();
  const r = await renderSignedOut(service);
  enterBirthYear(r, "20x5");
  isNotNull(r.queryByRole("textbox", { name: "Birth year" }));
  isNotNull(r.queryByText("Enter the four-digit year you were born."));
  r.unmount();
});

test("13 and over: the consent sentence, then exactly two doors, both shut until consent", async () => {
  const { service, calls } = fakeService();
  const r = await renderSignedOut(service);
  enterBirthYear(r, "1990");
  isNotNull(r.queryByText(consentSentence));
  const [google, email] = doors(r);
  equal(doors(r).length, 2);
  isTrue(/Continue with Google/.test(google.textContent ?? ""));
  isTrue(/sign-in link/.test(email.textContent ?? ""));
  isNull(r.queryByText(/facebook|microsoft/i));
  isNull(r.container.querySelector("input[type=password]"));
  isTrue((google as HTMLButtonElement).disabled);
  isTrue((email as HTMLButtonElement).disabled);
  fireEvent.change(r.getByRole("textbox", { name: "Email" }), {
    target: { value: "person@example.com" },
  });
  fireEvent.click(email);
  fireEvent.click(google);
  deepEqual(calls, [], "nothing leaves the browser before consent");
  r.unmount();
});

for (const [name, emailDoor] of [
  ["the server cannot send mail", async () => ({ email: false, google: true })],
  [
    "the server does not answer",
    () => Promise.reject(new Error("no connection")),
  ],
] as const) {
  test(`ISC-124: when ${name} only the Google door is drawn`, async () => {
    const { service } = fakeService();
    const r = await renderSignedOut({ ...service, emailDoor });
    enterBirthYear(r, "1990");
    deepEqual(
      doors(r).map((door) => door.textContent),
      ["Continue with Google"],
    );
    equal(r.container.querySelectorAll("form").length, 0);
    isNull(r.queryByRole("alert"));
    isNull(r.queryByText(/Signing in is off/));
    r.unmount();
  });
}

test("ISC-144: Google stays while the answer is pending, then its entire card goes when ruled out", async (t) => {
  const { service } = fakeService();
  const { promise, resolve } = Promise.withResolvers<SignInDoors>();
  const r = await renderSignedOut({ ...service, emailDoor: () => promise });
  t.after(() => r.unmount());
  enterBirthYear(r, "1990");
  const card = r
    .getByRole("button", { name: "Continue with Google" })
    .closest("section")!;
  isTrue(card.isConnected);
  isNull(r.queryByRole("textbox", { name: "Email" }));
  await act(async () => resolve({ email: true, google: false }));
  isFalse(card.isConnected);
  isNull(r.queryByRole("button", { name: "Continue with Google" }));
  isNotNull(r.queryByRole("textbox", { name: "Email" }));
});

test("ISC-144: only two definite negatives replace consent with Keep typing", async (t) => {
  const { service } = fakeService();
  const r = await renderSignedOut({
    ...service,
    emailDoor: async () => ({ email: false, google: false }),
  });
  t.after(() => r.unmount());
  enterBirthYear(r, "1990");
  isNotNull(
    r.queryByText(
      "Signing in is off right now. You can keep typing without an account.",
    ),
  );
  equal(r.getByRole("link", { name: "Keep typing" }).getAttribute("href"), "/");
  isNull(r.queryByText(consentSentence));
  isNull(r.queryByRole("checkbox"));
  equal(doors(r).length, 0);
});

for (const google of [
  true,
  false,
  undefined,
  null,
  "false",
  "true",
  0,
] as const) {
  test(`ISC-144: the Google card and failed-send message for google=${JSON.stringify(google)}`, async (t) => {
    const { service } = fakeService();
    fakeAdapter.on.GET(signInDoorsPath).replyWith({ email: true, google });
    t.after(() => {
      fakeAdapter.reset();
    });
    const r = await renderSignedOut({
      ...service,
      emailDoor: accountService.emailDoor,
      registerEmail: async () => {
        throw { status: 503, message: '{"error":"untrusted"}' };
      },
    });
    t.after(() => r.unmount());
    enterBirthYear(r, "1990");
    equal(
      r.queryByRole("button", { name: "Continue with Google" }) != null,
      google !== false,
    );
    fireEvent.click(r.getByRole("checkbox", { name: /I agree/ }));
    fireEvent.change(r.getByRole("textbox", { name: "Email" }), {
      target: { value: "person@example.com" },
    });
    await act(async () => {
      fireEvent.click(
        r.getByRole("button", { name: "Email me a sign-in link" }),
      );
    });
    equal(
      r.getByRole("alert").textContent,
      google === true
        ? "The email could not be sent. Continue with Google, or try again later."
        : "The email could not be sent. Try again later.",
    );
  });
}

test("ISC-125: every failed request offers Google when available", () => {
  for (const error of [
    new TypeError("Failed to fetch"),
    { status: 400 },
    { status: 429 },
    { status: 500, message: '{"error":{}}' },
    { status: 503 },
    null,
  ]) {
    isTrue(
      /^(The email could not be sent|Too many sign-in links)[^{}]*Google/.test(
        signInErrorText(error, Date.now(), true),
      ),
    );
  }
});

test("ISC-125: a limit's words show the person's own time; words the page does not know are never shown", () => {
  const now = Date.UTC(2026, 0, 1, 12);
  const time = new Date(Date.UTC(2026, 0, 2)).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
  equal(
    signInErrorText(
      { status: 503, message: mailLimitText("network", true) },
      now,
      true,
    ),
    `Too many sign-in emails were asked for from this network today. You can ask for one again after midnight UTC, which is ${time} for you. Continue with Google works now.`,
  );
  for (const [available, offered] of [
    [false, true],
    [true, false],
    [false, false],
  ]) {
    equal(
      signInErrorText(
        { status: 503, message: mailLimitText("network", offered) },
        now,
        available,
      ),
      mailLimitText("network", false, time),
    );
  }
  equal(
    signInErrorText({ status: 503, message: "Too many <b>things</b>" }, now),
    signInErrorText({ status: 503 }, now),
  );
});

test("after consent the email door sends the birth year and the consent", async () => {
  const { service, calls, bodies } = fakeService();
  const r = await renderSignedOut(service);
  enterBirthYear(r, "1990");
  fireEvent.click(r.getByRole("checkbox", { name: /I agree/ }));
  fireEvent.change(r.getByRole("textbox", { name: "Email" }), {
    target: { value: "person@example.com" },
  });
  await act(async () => {
    fireEvent.click(doors(r)[1]);
  });
  deepEqual(calls, ["registerEmail"]);
  deepEqual(bodies, [
    { email: "person@example.com", birthYear: 1990, consent: true },
  ]);
  isNotNull(r.queryByText(/We sent a sign-in link to/));
  r.unmount();
});

test("the page names the address the link was asked for, not one typed since", async () => {
  const { service } = fakeService();
  const { promise: sent, resolve: answer } = Promise.withResolvers<void>();
  const r = await renderSignedOut({ ...service, registerEmail: () => sent });
  enterBirthYear(r, "1990");
  fireEvent.click(r.getByRole("checkbox", { name: /I agree/ }));
  const email = r.getByRole("textbox", { name: "Email" });
  fireEvent.change(email, { target: { value: " first@example.com " } });
  fireEvent.click(doors(r)[1]);
  fireEvent.change(email, { target: { value: "second@example.com" } });
  await act(async () => {
    answer();
  });
  isNotNull(r.queryByText("first@example.com"));
  isNull(r.queryByText("second@example.com"));
  r.unmount();
});

test("after consent the Google door carries the birth year and the consent", async () => {
  const { service, calls } = fakeService();
  const r = await renderSignedOut(service);
  enterBirthYear(r, "1990");
  fireEvent.click(r.getByRole("checkbox", { name: /I agree/ }));
  fireEvent.click(doors(r)[0]);
  deepEqual(calls, [
    "goTo /auth/oauth-init/google?birthYear=1990&consent=true",
  ]);
  r.unmount();
});

const user: UserDetails = {
  id: "u1",
  email: "person@example.com",
  name: "Person",
  anonymized: false,
  externalId: [],
  order: null,
  createdAt: "2026-11-02T00:00:00Z",
};

/** Lets this browser's database answer. */
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
  });

test("signed in: sign out, delete account, and one Read sync per sign-in", async () => {
  localStorage.clear();
  const { service, calls } = fakeService();
  const view = () => (
    <TestProviders user={user} path="/account">
      <AccountView service={service} thisYear={2026} />
    </TestProviders>
  );
  const r = render(view());
  await settle();
  isNotNull(r.queryByText(/person@example.com/));
  isNotNull(r.queryByRole("button", { name: "Sign out" }));
  isNotNull(r.queryByRole("button", { name: "Delete account" }));
  isNull(r.container.querySelector("input[type=password]"));
  deepEqual(calls, ["syncReadProgress"]);
  r.unmount();

  const again = render(view());
  await settle();
  deepEqual(calls, ["syncReadProgress"], "not again in the same sign-in");
  await act(async () => {
    fireEvent.click(again.getByRole("button", { name: "Delete account" }));
  });
  await settle();
  deepEqual(calls, [
    "syncReadProgress",
    "deleteAccount u1",
    "forgetDays u1",
    "goTo /",
  ]);
  again.unmount();
});

test("signing out clears the sync mark so the next sign-in merges again", async () => {
  localStorage.clear();
  const { service, calls } = fakeService();
  const r = render(
    <TestProviders user={user} path="/account">
      <AccountView service={service} thisYear={2026} />
    </TestProviders>,
  );
  await settle();
  fireEvent.click(r.getByRole("button", { name: "Sign out" }));
  await settle();
  deepEqual(calls, ["syncReadProgress", "goTo /auth/logout"]);
  equal(localStorage.length, 0);
  r.unmount();
});

test("an account that agreed before the sentence named days reads it, and sends no day until it agrees", async () => {
  localStorage.clear();
  const { service, calls } = fakeService({ agreed: false });
  await service.days.add(60_000);
  const r = render(
    <TestProviders user={user} path="/account">
      <AccountView service={service} thisYear={2026} />
    </TestProviders>,
  );
  await settle();
  isNotNull(r.queryByText(consentSentence));
  isNotNull(r.queryByText(/stay in this browser/));
  deepEqual(calls, ["syncReadProgress"]);

  await act(async () => {
    fireEvent.click(r.getByRole("button", { name: "I agree" }));
  });
  await settle();
  isNull(r.queryByText(consentSentence));
  isNotNull(r.queryByText(/reading progress and typing days/));
  deepEqual(calls, ["syncReadProgress", "putDays 1"]);
  r.unmount();
});

const renderSignedIn = async (service: AccountService) => {
  localStorage.clear();
  const r = render(
    <TestProviders user={user} path="/account">
      <AccountView service={service} thisYear={2026} />
    </TestProviders>,
  );
  await settle();
  return r;
};
const press = async (r: RenderResult, name: string) => {
  await act(async () => {
    fireEvent.click(r.getByRole("button", { name }));
  });
  await settle();
};

test("while the server does not say whether the person agreed, the page does not say that days are kept", async () => {
  const { service, calls, server } = fakeService({ agreed: false });
  server.down = true;
  localStorage.clear();
  const first = render(
    <TestProviders user={user} path="/account">
      <AccountView service={service} thisYear={2026} />
    </TestProviders>,
  );
  isNull(first.queryByText(/and typing days/), "before anything is known");
  await settle();
  first.unmount();
  calls.length = 0;
  const r = await renderSignedIn(service);
  isNull(r.queryByText(/and typing days/));
  isNotNull(r.queryByText(/has not told us yet whether your typing days/));
  isNull(r.queryByRole("button", { name: "I agree" }));

  server.down = false; // Found out later, without a reload.
  await act(async () => {
    window.dispatchEvent(new window.Event("focus"));
  });
  await settle();
  isNull(r.queryByText(/has not told us yet/));
  isNull(r.queryByText(/and typing days/));
  isNotNull(r.queryByRole("button", { name: "I agree" }));
  deepEqual(calls, ["syncReadProgress"]);
  r.unmount();
});

test("signing out with typing the account does not have says so and erases nothing until the person chooses", async () => {
  const { service, calls, server } = fakeService();
  const r = await renderSignedIn(service);
  server.down = true;
  await act(() => service.days.add(25 * 60_000));
  await press(r, "Sign out");
  isNotNull(r.queryByText(new RegExp(goalCopy.unsent["unsent today"])));
  deepEqual(calls, ["syncReadProgress"]);
  equal(service.days.view().days[0].minutes, 25);

  await press(r, "Stay signed in");
  isNull(r.queryByText(new RegExp(goalCopy.unsent["unsent today"])));
  equal(service.days.view().days[0].minutes, 25);

  await press(r, "Sign out");
  await press(r, "Sign out anyway");
  deepEqual(calls, ["syncReadProgress", "goTo /auth/logout"]);
  deepEqual(service.days.view().days, []);
  r.unmount();
});

test("a page of one account, with another signed in since, neither deletes nor signs out: it says who it was for", async () => {
  for (const button of ["Delete account", "Sign out"]) {
    const { service, calls, server } = fakeService();
    const r = await renderSignedIn(service);
    server.session = "u2";
    await press(r, button);
    isNotNull(r.queryByText(/no longer signed in as person@example.com/));
    isNull(r.queryByRole("button", { name: button }));
    deepEqual(calls, ["syncReadProgress"]);
    await press(r, goalCopy.reload);
    deepEqual(calls, ["syncReadProgress", "goTo /account"]);
    r.unmount();
  }
});

for (const [button, then] of [
  ["Sign out", ["goTo /auth/logout"]],
  ["Delete account", ["deleteAccount u1", "forgetDays u1", "goTo /"]],
] as const) {
  test(`${button}: a browser that would not remove its copy is not said to have`, async () => {
    class Stuck extends IdbDays {
      override erase = async () => false;
    }
    const { service, calls } = fakeService({
      local: new Stuck(new IDBFactory()),
    });
    const r = await renderSignedIn(service);
    await press(r, button);
    isNotNull(r.queryByText(goalCopy.eraseAgain));
    deepEqual(calls, ["syncReadProgress", ...then.slice(0, -1)]);
    await press(r, "Continue");
    deepEqual(calls, ["syncReadProgress", ...then]);
    r.unmount();
    localStorage.clear();
  });
}

test("a page from before the site was updated: Delete account says so, that nothing was deleted, and how to go on", async () => {
  // The store hears nothing of it: the server still takes this page's days.
  const { service, calls } = fakeService();
  const r = await renderSignedIn({
    ...service,
    deleteAccount: async () => {
      throw { status: 409 };
    },
  });
  await press(r, "Delete account");
  isNotNull(r.queryByText(goalCopy.movedTitle));
  const words = r.getByRole("alert").textContent!;
  isTrue(words.includes(notDeleted));
  isTrue(words.includes("the site was updated after this page was loaded"));
  isNull(r.queryByRole("button", { name: "Delete account" }));
  await press(r, goalCopy.reload);
  deepEqual(calls, ["syncReadProgress", "goTo /account"]);
  r.unmount();
});

test("the account page with nobody signed in erases nobody's days, however it was reached", async () => {
  const local = new IdbDays(new IDBFactory());
  const days = [{ date: "2027-03-01", minutes: 12, goal: 30, met: false }];
  await local.setOwner("u1", 30);
  await local.put(days, "u1");
  const { service, calls } = fakeService({ local });
  const r = await renderSignedOut(service);
  await settle();
  r.unmount();
  deepEqual(calls, []);
  deepEqual((await local.setOwner("u1", 30)).days, days);
});

test("the account page names the account it deletes", async () => {
  fakeAdapter.reset();
  const named: unknown[] = [];
  fakeAdapter.on.DELETE("/_/account").reply(async (request) => {
    named.push(new Headers(request.headers as any).get("X-Gutentype-Account"));
    const status = named.length === 1 ? 204 : 409;
    return await FakeHttpResponse.of("", { status })(request);
  });
  try {
    await accountService.deleteAccount("u1");
    // The page knows a refusal by its status.
    await rejects(accountService.deleteAccount("u1"), { status: 409 });
  } finally {
    fakeAdapter.reset();
  }
  deepEqual(named, ["u1", "u1"]);
});

test("an account that already agreed is not asked again", async () => {
  localStorage.clear();
  const { service } = fakeService();
  const r = render(
    <TestProviders user={user} path="/account">
      <AccountView service={service} thisYear={2026} />
    </TestProviders>,
  );
  await settle();
  isNull(r.queryByText(consentSentence));
  isNull(r.queryByRole("button", { name: "I agree" }));
  r.unmount();
});

test("the sentence names what is stored: books and chapters, days and minutes", () => {
  isTrue(/email/.test(consentSentence));
  isTrue(/which books and chapters/.test(consentSentence));
  isTrue(/which days/.test(consentSentence));
  isTrue(/how many minutes/.test(consentSentence));
});

test("agreeing on the form counts for the account with that address, and for no other", async () => {
  localStorage.clear();
  fakeAdapter.reset();
  fakeAdapter.on
    .POST("/auth/login/register-email")
    .replyWith("", { status: 200 });
  try {
    isFalse(daysAgreement.has("form-1"));
    await accountService.registerEmail({
      email: "person@example.com",
      birthYear: 1990,
      consent: true,
    });
    daysAgreement.arrived({ id: "form-2", email: "other@example.com" });
    isFalse(daysAgreement.has("form-2"));
    daysAgreement.arrived({ id: "form-1", email: "person@example.com" });
    isTrue(daysAgreement.has("form-1"));
  } finally {
    fakeAdapter.reset();
    accountService.forgetDays("form-1");
  }
  isFalse(daysAgreement.has("form-1"));
});
