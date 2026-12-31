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
import {
  createDrillStore,
  type DrillResult,
  drillStore,
  keptStore,
  keysAgreement,
  missingTotal,
} from "@gutentype/engine";
import { IdbReadRows } from "@gutentype/read";
import { type UserDetails } from "@keybr/pages-shared";
import {
  act,
  fireEvent,
  render,
  type RenderResult,
  waitFor,
} from "@testing-library/react";
import {
  deepEqual,
  doesNotMatch,
  equal,
  isFalse,
  isNotNull,
  isNull,
  isTrue,
  match,
  rejects,
} from "rich-assert";
import { keysCopy } from "./account/keys.ts";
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
  keysAgreed = agreed,
  ...options
}: { agreed?: boolean; keysAgreed?: boolean } & DaysStoreOptions = {}) {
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
    ...fakeKeys(server, keysAgreed),
  };
  return { service, calls, bodies, server, keys: fakeOf(service) };
}

/** What the page asks of the keystroke record and the name, with a stand-in for both. */
class FakeKeys {
  readonly calls: string[] = [];
  /** Verses this browser has not sent. */
  unsent = 0;
  /** Verses the server refused, by its reason. Those refused for the clock are among the unsent. */
  notKept = { clock: 0, overlap: 0, text: 0, full: 0 };
  /** Typed in another tab once the page has counted. */
  late = 0;
  /** The browser lets us remove its copy. */
  erases = true;
  name: string | null = null;
  ranked = true;
  /** The answer to the next name, in place of taking it. */
  answer: { reason: string } | null | undefined = undefined;
  #agreed: boolean;
  readonly #server: { down: boolean; session: string };

  constructor(server: { down: boolean; session: string }, agreed: boolean) {
    this.#server = server;
    this.#agreed = agreed;
  }

  #sync(id: string) {
    if (id !== this.#server.session) return "refused";
    if (!this.#agreed) return "consent-required";
    if (this.#server.down) return "unavailable";
    this.calls.push(`sent ${this.unsent}`);
    this.unsent = this.notKept.clock;
    return "synced";
  }

  #missing() {
    return { ...this.notKept, unsent: this.unsent };
  }

  open = async ({ id }: { id: string }) => {
    this.calls.push(`open ${id}`);
    return this.#sync(id);
  };
  agreed = () => this.#agreed;
  agree = async (id: string) => {
    this.calls.push(`agree ${id}`);
    this.#agreed = true;
    return this.#sync(id);
  };
  missing = async (_id: string) => this.#missing();
  settle = async (id: string) => {
    if (this.#sync(id) === "refused") return "refused";
    return missingTotal(this.#missing()) > 0 ? this.#missing() : "sent";
  };
  erase = async (id: string, shown: number) => {
    this.unsent += this.late;
    this.late = 0;
    if (missingTotal(this.#missing()) > shown) {
      this.calls.push(`kept ${id}`);
      return this.#missing();
    }
    this.calls.push(`erase ${id}`);
    return this.erases;
  };
  forget = (id: string) => {
    this.calls.push(`forget ${id}`);
  };
}

const fakes = new WeakMap<AccountService["keys"], FakeKeys>();
/** The stand-in behind a service's keys. */
const fakeOf = ({ keys }: AccountService): FakeKeys => fakes.get(keys)!;

function fakeKeys(
  server: { down: boolean; session: string },
  agreed: boolean,
): Pick<AccountService, "keys" | "names"> {
  const fake = new FakeKeys(server, agreed);
  const keys = fake as AccountService["keys"];
  fakes.set(keys, fake);
  const refused = (id: string) => id !== server.session;
  return {
    keys,
    names: {
      get: async (id) =>
        refused(id)
          ? "refused"
          : server.down
            ? null
            : { name: fake.name, ranked: fake.ranked },
      put: async (id, name) => {
        if (refused(id)) return "refused";
        fake.calls.push(`name ${name}`);
        if (fake.answer !== undefined) return fake.answer;
        fake.name = name;
        return { name };
      },
      remove: async (id) => {
        if (refused(id)) return "refused";
        if (server.down) return null;
        fake.name = null;
        return "removed";
      },
    },
  };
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
const settle = (ms = 50) =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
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

/** The page of `user` in a browser that holds a verse of theirs, one of somebody else's, and the server's answers. */
async function browserWithVerses(t: { after: (fn: () => unknown) => void }) {
  const verse = { book: "john", chapter: 1, speed: 200, accuracy: 1, ts: 1 };
  const page = globalThis as { __PAGE_DATA__?: unknown };
  const saved = globalThis.fetch;
  const server = { down: false };
  const sent: unknown[] = [];
  globalThis.fetch = (async (_: unknown, init: RequestInit) => {
    if (server.down) throw new TypeError("Failed to fetch");
    if (init.method !== "PUT") return Response.json({ rows: [] });
    sent.push(...JSON.parse(String(init.body)).rows);
    return new Response(null, { status: 204 });
  }) as typeof fetch;
  t.after(async () => {
    globalThis.fetch = saved;
    delete page.__PAGE_DATA__;
    await new IdbReadRows().clear();
  });
  localStorage.clear();
  page.__PAGE_DATA__ = { user };
  await new IdbReadRows("u1").put([{ ...verse, pack: "bsb", verse: 1 }]);
  await new IdbReadRows("u2").put([{ ...verse, pack: "bsb", verse: 2 }]);
  const left = async (owner: string) =>
    (await new IdbReadRows(owner).read("bsb")).map(({ verse }) => verse);
  return { server, sent, left };
}

/** The page has gone on: several stores of the browser were emptied first, which a busy machine takes longer for. */
const wentTo = (calls: readonly string[], url: string) =>
  waitFor(() => equal(calls.at(-1), `goTo ${url}`));

test("ISC-205: Sign out sends the verses the account lacks and takes them out of this browser", async (t) => {
  const { sent, left } = await browserWithVerses(t);
  const { service, calls } = fakeService();
  const r = await renderSignedIn(service);
  await press(r, "Sign out");
  await wentTo(calls, "/auth/logout");
  equal(sent.length, 1);
  deepEqual(await left("u1"), []);
  deepEqual(await left("u2"), [2]);
  r.unmount();
});

test("ISC-205: verses that could not be sent at sign-out stay for their account", async (t) => {
  const { server, left } = await browserWithVerses(t);
  const { service, calls } = fakeService();
  const r = await renderSignedIn(service);
  server.down = true;
  await press(r, "Sign out");
  await wentTo(calls, "/auth/logout");
  deepEqual(await left("u1"), [1]);
  r.unmount();
});

test("ISC-205: deleting the account takes its verses out of this browser, or says that it could not", async (t) => {
  const { left } = await browserWithVerses(t);
  const { service, calls } = fakeService();
  const r = await renderSignedIn(service);
  await press(r, "Delete account");
  await wentTo(calls, "/");
  deepEqual(await left("u1"), []);
  deepEqual(await left("u2"), [2]);
  r.unmount();

  const other = fakeService();
  const again = await renderSignedIn(other.service);
  t.mock.method(IdbReadRows.prototype, "erase", async () => {
    throw new Error("blocked");
  });
  await press(again, "Delete account");
  await again.findByText(/remove its copy of the verses you typed/);
  await press(again, "Continue");
  await wentTo(other.calls, "/");
  again.unmount();
});

const learned: DrillResult = {
  id: "d1",
  at: 1,
  request: { kind: "clean" },
  finished: true,
  passed: true,
  items: [],
};
const chosen = { lever: "speed", at: 500, above: true } as const;
const weekGoal = { week: "2027-03-01", mark: chosen, chapters: 2 } as const;

/** What Learn keeps in this browser for `user` and for somebody else. After `renderSignedIn`, which clears a part. */
async function browserWithDrills(t: { after: (fn: () => unknown) => void }) {
  t.after(async () => {
    for (const owner of ["u1", "u2", null]) {
      await drillStore.forget(owner);
      keptStore.forget(owner);
    }
  });
  for (const owner of ["u1", "u2"]) {
    await drillStore.keep(owner, { ...learned, id: owner });
    keptStore.chooseMark(owner, chosen);
    keptStore.keepGoal(owner, weekGoal);
  }
  /** Read from storage by a page of its own. */
  return async (owner: string | null) => {
    const store = createDrillStore();
    await store.load(owner);
    return {
      drills: store.view(owner).results.map(({ id }) => id),
      mark: keptStore.mark(owner),
      goal: keptStore.goal(owner, weekGoal.week),
    };
  };
}
const nothingLeft = { drills: [], mark: null, goal: null };

for (const [name, url] of [
  ["Sign out", "/auth/logout"],
  ["Delete account", "/"],
] as const) {
  test(`ISC-199: "${name}" takes the account's drills, its mark and its goal out of this browser, and nobody else's`, async (t) => {
    await browserWithVerses(t);
    const { service, calls } = fakeService();
    const r = await renderSignedIn(service);
    const left = await browserWithDrills(t);
    deepEqual(await left("u1"), {
      drills: ["u1"],
      mark: chosen,
      goal: weekGoal,
    });
    await press(r, name);
    await wentTo(calls, url);
    deepEqual(await left("u1"), nothingLeft);
    deepEqual(await left("u2"), {
      drills: ["u2"],
      mark: chosen,
      goal: weekGoal,
    });
    deepEqual(await left(null), nothingLeft);
    r.unmount();
  });

  test(`ISC-199: "${name}" says so when the browser did not let the drills go`, async (t) => {
    await browserWithVerses(t);
    const { service, calls } = fakeService();
    const r = await renderSignedIn(service);
    await browserWithDrills(t);
    const refused = t.mock.method(drillStore, "forget", async () => {
      throw new Error("blocked");
    });
    await press(r, name);
    await r.findByText(/remove its copy of your drills/);
    refused.mock.restore();
    equal(keptStore.mark("u1"), null, "the rest is gone all the same");
    await press(r, "Continue");
    await wentTo(calls, url);
    r.unmount();
  });
}

test("ISC-199: signing out takes along the drills done signed out before, and leaves none to the next account", async (t) => {
  await browserWithVerses(t);
  await createDrillStore().keep(null, { ...learned, id: "guest" });
  const { service, calls } = fakeService();
  const r = await renderSignedIn(service);
  const left = await browserWithDrills(t);
  await press(r, "Sign out");
  await wentTo(calls, "/auth/logout");
  deepEqual((await left(null)).drills, []);
  deepEqual((await left("u1")).drills, []);
  deepEqual((await left("u2")).drills, ["u2"]);
  r.unmount();
});

test("ISC-205: verses typed after a session ran out are the account's as soon as it is back on this page", async (t) => {
  const { left } = await browserWithVerses(t);
  const { service } = fakeService();
  (await renderSignedIn(service)).unmount(); // The mark of the first sync is set.
  const [verse] = await new IdbReadRows("u2").read("bsb");
  await new IdbReadRows().put([{ ...verse, pack: "kjv" }]);
  const r = render(
    <TestProviders user={user} path="/account">
      <AccountView service={service} thisYear={2026} />
    </TestProviders>,
  );
  await settle();
  const guests = await new IdbReadRows().read("kjv");
  r.unmount();
  deepEqual(guests, []);
  deepEqual(await left("u1"), [1]);
  equal((await new IdbReadRows("u1").read("kjv")).length, 1);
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
  await settle(200); // Leaving empties one store of the browser after the other.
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

test("ISC-168: Continue after signing out does not sign out another account that signed in meanwhile", async () => {
  const { service, calls, server, keys } = fakeService();
  keys.erases = false;
  const r = await renderSignedIn(service);
  await press(r, "Sign out");
  isNotNull(r.queryByText(keysCopy.eraseAgain));
  server.session = "u2";
  await press(r, "Continue");
  isNotNull(r.queryByText(/no longer signed in as person@example.com/));
  deepEqual(calls, ["syncReadProgress"]);
  r.unmount();
  localStorage.clear();
});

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

test("ISC-167: one press on the whole sentence agrees to the days and the keystrokes", async () => {
  const { service, calls, keys } = fakeService({ agreed: false });
  await service.days.add(60_000);
  keys.unsent = 3;
  const r = await renderSignedIn(service);
  isNotNull(r.queryByText(consentSentence));
  isNotNull(r.queryByText(keysCopy.askBoth));
  isNull(r.queryByText(keysCopy.askTitle), "one card asks, not two");
  deepEqual(keys.calls, ["open u1"]);
  await press(r, "I agree");
  deepEqual(calls, ["syncReadProgress", "putDays 1"]);
  deepEqual(keys.calls, ["open u1", "agree u1", "sent 3"]);
  isNull(r.queryByRole("button", { name: "I agree" }));
  r.unmount();
});

test("ISC-167: an account that agreed before the sentence named keystrokes is asked, and sends none until it agrees", async () => {
  const { service, keys } = fakeService({ keysAgreed: false });
  keys.unsent = 3;
  const r = await renderSignedIn(service);
  const card = r.container.querySelector('[data-gt="keys-sentence"]')!;
  equal(
    card.textContent,
    "Keep your keystrokes with your account" +
      "Your account would also store every key you press in Read, with its timing and whether it was right. Key timing like this can identify a person." +
      "Until you agree, they stay in this browser and your score is not ranked." +
      "I agree",
  );
  isNull(r.queryByText(consentSentence));
  isNull(r.queryByText(new RegExp(keysCopy.kept)));
  isNull(
    r.container.querySelector('[data-gt="leaderboard-name"]'),
    "no name for someone who is not ranked",
  );
  deepEqual(keys.calls, ["open u1"]);

  await press(r, "I agree");
  deepEqual(keys.calls, ["open u1", "agree u1", "sent 3"]);
  isFalse(card.isConnected);
  isNotNull(r.queryByText(new RegExp(keysCopy.kept)));
  isNotNull(r.queryByRole("textbox", { name: "Your name on the leaderboard" }));
  r.unmount();
});

test("ISC-167: signing out with keystrokes the account does not have says so and erases nothing until the person chooses", async () => {
  for (const keysAgreed of [true, false]) {
    const { service, calls, server, keys } = fakeService({ keysAgreed });
    const r = await renderSignedIn(service);
    server.down = true;
    keys.unsent = 2;
    await press(r, "Sign out");
    isNotNull(r.queryByText(/does not have the keystrokes of 2 verses/));
    isNotNull(
      r.queryByText(keysAgreed ? /when it can/ : /once you agree below/),
    );
    isFalse(keys.calls.includes("erase u1"));
    deepEqual(calls, ["syncReadProgress"]);
    await press(r, "Stay signed in");
    isNull(r.queryByText(/does not have the keystrokes/));
    await press(r, "Sign out");
    await press(r, "Sign out anyway");
    isTrue(keys.calls.includes("erase u1"));
    deepEqual(calls, ["syncReadProgress", "goTo /auth/logout"]);
    r.unmount();
  }
});

test("choosing to lose the keystrokes is not choosing to lose the days", async () => {
  const { service, calls, server, keys } = fakeService();
  const r = await renderSignedIn(service);
  server.down = true;
  keys.unsent = 1;
  await act(() => service.days.add(25 * 60_000));
  await press(r, "Sign out");
  await press(r, "Sign out anyway");
  isNotNull(r.queryByText(new RegExp(goalCopy.unsent["unsent today"])));
  isFalse(keys.calls.includes("erase u1"));
  equal(service.days.view().days[0].minutes, 25);
  await press(r, "Sign out anyway");
  isTrue(keys.calls.includes("erase u1"));
  deepEqual(calls, ["syncReadProgress", "goTo /auth/logout"]);
  r.unmount();
});

test("ISC-168: deleting the account takes its keystrokes and its agreement out of this browser, or says that it could not", async () => {
  const { service, calls, keys } = fakeService();
  keys.erases = false;
  keys.unsent = 4;
  const r = await renderSignedIn(service);
  keys.calls.length = 0;
  await press(r, "Delete account");
  deepEqual(keys.calls, ["forget u1", "erase u1"], "nothing more is sent");
  isNotNull(r.queryByText(keysCopy.eraseAgain));
  isNull(r.queryByText(goalCopy.eraseAgain));
  await press(r, "Continue");
  equal(calls.at(-1), "goTo /");
  r.unmount();
});

test("ISC-167: agreeing while the sign-out card is up sends the verses and takes the card down", async () => {
  const { service, keys } = fakeService({ keysAgreed: false });
  const r = await renderSignedIn(service);
  const card = () => r.container.querySelector('[data-gt="keys-unsent"]');
  keys.unsent = 3;
  await press(r, "Sign out");
  match(card()!.textContent!, /the keystrokes of 3 verses/);
  await press(r, "I agree");
  isTrue(keys.calls.includes("sent 3"));
  isNull(card());
  isNotNull(r.queryByRole("button", { name: "Sign out" }));

  // One the account refuses is still to be lost by a sign-out, so then the card stays.
  r.unmount();
  const other = fakeService({ keysAgreed: false });
  const again = await renderSignedIn(other.service);
  other.keys.unsent = 2;
  other.keys.notKept.overlap = 1;
  await press(again, "Sign out");
  await press(again, "I agree");
  isNotNull(again.queryByText(/does not have the keystrokes of 1 verse /));
  again.unmount();
});

test("ISC-168: what was typed in another tab since the person chose is not erased without a new choice", async () => {
  const { service, calls, server, keys } = fakeService();
  const r = await renderSignedIn(service);
  server.down = true;
  keys.unsent = 2;
  await press(r, "Sign out");
  keys.unsent = 3;
  await press(r, "Sign out anyway");
  isNotNull(r.queryByText(/does not have the keystrokes of 3 verses/));
  // And one that lands between the page's last look and the erase itself.
  keys.late = 1;
  await press(r, "Sign out anyway");
  isNotNull(r.queryByText(/does not have the keystrokes of 4 verses/));
  isFalse(keys.calls.includes("erase u1"));
  deepEqual(calls, ["syncReadProgress"]);
  await press(r, "Stay signed in");
  equal(calls.at(-1), "goTo /account", "the days left already");
  r.unmount();
});

test("ISC-168: verses waiting for the clock and verses refused are named with their numbers, and counted before an erase", async () => {
  const { service, keys } = fakeService();
  keys.unsent = 2;
  keys.notKept = { clock: 2, overlap: 1, text: 3, full: 0 };
  const r = await renderSignedIn(service);
  const text = (part: string) =>
    r.container.querySelector(`[data-gt="${part}"]`)?.textContent ?? "";
  match(text("keys-clock"), /clock is ahead of the right time.*2 verses/);
  match(text("keys-not-kept"), /did not keep 4 verses/);
  match(text("keys-not-kept"), /1 verse: typed at the same time/);
  match(text("keys-not-kept"), /3 verses: the wording/);
  doesNotMatch(text("keys-not-kept"), /at most/);
  await press(r, "Sign out");
  match(
    text("keys-unsent"),
    /the keystrokes of 6 verses.*sends the ones your account can take/,
  );
  isFalse(keys.calls.includes("erase u1"));
  await press(r, "Sign out anyway");
  isTrue(keys.calls.includes("erase u1"));
  r.unmount();
});

test("an account that has every verse shows neither note", async () => {
  const { service } = fakeService();
  const r = await renderSignedIn(service);
  isNull(r.container.querySelector('[data-gt="keys-clock"]'));
  isNull(r.container.querySelector('[data-gt="keys-not-kept"]'));
  r.unmount();
});

test("ISC-168: the question before deleting the account says how many verses only this browser has", async () => {
  const { service, keys } = fakeService({ keysAgreed: false });
  keys.unsent = 4;
  const asked: string[] = [];
  const r = await renderSignedIn({
    ...service,
    confirm: (question) => {
      asked.push(question);
      return false;
    },
  });
  await press(r, "Delete account");
  equal(asked.length, 1);
  match(asked[0], /4 verses/);
  isFalse(keys.calls.includes("erase u1"));
  r.unmount();
});

const nameField = (r: RenderResult) =>
  r.getByRole("textbox", {
    name: "Your name on the leaderboard",
  }) as HTMLInputElement;
const enterName = async (r: RenderResult, name: string) => {
  fireEvent.change(nameField(r), { target: { value: name } });
  await press(r, "Use this name");
};

test("ISC-165, ISC-166: the name is empty until it is typed, and a refusal shows the server's reason", async () => {
  const { service, keys } = fakeService();
  const r = await renderSignedIn(service);
  equal(nameField(r).value, "", "not the account's name or address");
  isNotNull(
    r.queryByText(
      "Everyone can see this name with your score and your place. Your email is never shown. Without a name you are ranked, but not listed.",
    ),
  );
  isTrue(
    r.getByRole("button", { name: "Use this name" }).hasAttribute("disabled"),
  );

  const reason = "That name has a word we do not allow. Choose another name.";
  keys.answer = { reason };
  await enterName(r, "Bad Word");
  equal(r.getByRole("alert").textContent, reason);
  equal(nameField(r).getAttribute("aria-invalid"), "true");
  equal(nameField(r).getAttribute("aria-describedby"), r.getByRole("alert").id);
  equal(nameField(r).value, "Bad Word", "what was typed is still there");

  keys.answer = null;
  await enterName(r, "Paper Boat");
  equal(
    r.getByRole("alert").textContent,
    "Your name could not be set. Try again.",
  );
  equal(nameField(r).getAttribute("aria-invalid"), "false");

  keys.answer = undefined;
  await enterName(r, "  Paper Boat ");
  isNull(r.queryByRole("alert"));
  equal(keys.calls.at(-1), "name Paper Boat");
  equal(
    r.getByRole("status").textContent?.trim(),
    "You are on the leaderboard as Paper Boat.",
  );
  equal(
    r.getByRole("link", { name: "See the leaderboard" }).getAttribute("href"),
    "/leaderboard",
  );
  r.unmount();
});

test("ISC-164: a name can be changed and removed; without a place yet it is not said to be listed", async () => {
  const { service, keys } = fakeService();
  keys.name = "Paper Boat";
  keys.ranked = false;
  const r = await renderSignedIn(service);
  isNotNull(r.queryByText(/You are listed once your score has a place/));
  await press(r, "Change name");
  equal(nameField(r).value, "Paper Boat");
  await press(r, "Keep the old name");
  isNotNull(r.queryByText("Paper Boat"));
  await press(r, "Change name");
  await enterName(r, "Tin Kite");
  isNotNull(r.queryByText("Tin Kite"));
  await press(r, "Remove name");
  equal(keys.name, null);
  equal(nameField(r).value, "");
  r.unmount();
});

test("ISC-164, ISC-165: before the score has a place, the name form does not say that the person is ranked", async () => {
  const { service, keys } = fakeService();
  keys.ranked = false;
  const r = await renderSignedIn(service);
  isNotNull(nameField(r));
  isNull(r.queryByText(/you are ranked/));
  isNotNull(
    r.queryByText(
      "Once your score has a place, everyone can see this name with your score and your place. Your email is never shown.",
    ),
  );
  r.unmount();
});

test("a name that could not be loaded is not said to be missing", async () => {
  const { service, server, keys } = fakeService();
  keys.name = "Paper Boat";
  server.down = true;
  const r = await renderSignedIn(service);
  isNotNull(r.queryByText("Your leaderboard name could not be loaded."));
  isNull(r.queryByRole("textbox"));
  server.down = false;
  await press(r, "Try again");
  isNotNull(r.queryByText("Paper Boat"));
  r.unmount();
});

test("the name's requests name the account; a refusal is read from the 400 body", async () => {
  const asked: string[] = [];
  let answer = () => Response.json({ name: "Paper Boat", place: 3 });
  const fetching = mock.method(
    globalThis,
    "fetch",
    async (path: string, init: RequestInit) => {
      const account = new Headers(init.headers).get("X-Gutentype-Account");
      asked.push(`${init.method} ${path} ${account} ${init.body ?? ""}`);
      return answer();
    },
  );
  try {
    const { names } = accountService;
    deepEqual(await names.get("u1"), { name: "Paper Boat", ranked: true });
    deepEqual(await names.put("u1", "Paper Boat"), { name: "Paper Boat" });
    answer = () => Response.json({ name: null });
    equal(await names.remove("u1"), "removed");
    deepEqual(asked, [
      "GET /_/gutentype/score u1 ",
      'PUT /_/gutentype/name u1 {"name":"Paper Boat"}',
      "DELETE /_/gutentype/name u1 ",
    ]);
    answer = () => Response.json({ reason: "It is taken." }, { status: 400 });
    deepEqual(await names.put("u1", "Paper Boat"), { reason: "It is taken." });
    answer = () => Response.json({ error: {} }, { status: 400 });
    equal(await names.put("u1", "Paper Boat"), null);
    answer = () => new Response("<html>", { status: 502 });
    equal(await names.get("u1"), null);
    for (const status of [403, 409]) {
      answer = () => Response.json({}, { status });
      equal(await names.put("u1", "Paper Boat"), "refused");
    }
  } finally {
    fetching.mock.restore();
  }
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
    // The keystrokes have a mark of their own, so an older agreement never counts for them.
    isFalse(keysAgreement.has("form-1"));
    keysAgreement.arrived({ id: "form-2", email: "other@example.com" });
    isFalse(keysAgreement.has("form-2"));
    keysAgreement.arrived({ id: "form-1", email: "person@example.com" });
    isTrue(keysAgreement.has("form-1"));
  } finally {
    fakeAdapter.reset();
    accountService.forgetDays("form-1");
    accountService.keys.forget("form-1");
  }
  isFalse(daysAgreement.has("form-1"));
  isFalse(keysAgreement.has("form-1"));
});
