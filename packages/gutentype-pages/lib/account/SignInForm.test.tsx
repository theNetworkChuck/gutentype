import { equal, ok } from "node:assert/strict";
import { afterEach, test, type TestContext } from "node:test";
import { fakeAdapter, FakeHttpResponse, Recorder } from "@fastr/fetch";
import { signInDoorsPath } from "@gutentype/content";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { TestProviders } from "../providers.test-helper.tsx";
import { accountService, AccountView } from "./AccountView.tsx";

afterEach(() => {
  cleanup();
  fakeAdapter.reset();
});

async function openAccount(year = "1990") {
  const view = render(
    <TestProviders path="/account">
      <AccountView thisYear={2026} />
    </TestProviders>,
  );
  await act(async () => {}); // Let the first availability request settle.
  fireEvent.change(view.getByRole("textbox", { name: "Birth year" }), {
    target: { value: year },
  });
  fireEvent.click(view.getByRole("button", { name: "Continue" }));
  return view;
}

test("ISC-139: the sent answer explains what to do if no email arrives", async () => {
  const email = "someone@example.com";
  fakeAdapter.on.GET(signInDoorsPath).replyWith({ email: true });
  fakeAdapter.on.POST("/auth/login/register-email").replyWith({ email });
  const view = await openAccount();
  fireEvent.click(view.getByRole("checkbox", { name: "I agree" }));
  fireEvent.change(view.getByRole("textbox", { name: "Email" }), {
    target: { value: email },
  });
  await act(async () => {
    fireEvent.click(
      view.getByRole("button", { name: "Email me a sign-in link" }),
    );
  });
  equal(
    view.getByText(email).closest("p")?.textContent,
    `We sent a sign-in link to ${email}. It works once and expires in 15 minutes. If the email does not arrive, try again later.`,
  );
  fireEvent.click(view.getByRole("button", { name: "Send another link" }));
  ok(view.getByRole("textbox", { name: "Email" }));
});

test("ISC-143: a failed mail check recovers on the same form with consent intact", async ({
  mock,
}) => {
  mock.timers.enable({ apis: ["setTimeout"] });
  let checks = 0;
  fakeAdapter.on.GET(signInDoorsPath).reply(async (request) => {
    checks++;
    return checks === 1
      ? FakeHttpResponse.of("", { status: 503 })(request)
      : FakeHttpResponse.of({ email: true })(request);
  });
  const view = await openAccount();
  equal(checks, 1);
  ok(!view.queryByRole("textbox", { name: "Email" }));
  fireEvent.click(view.getByRole("checkbox", { name: "I agree" }));
  ok(view.getByRole("button", { name: "Continue with Google" }));

  await act(async () => mock.timers.tick(1000));
  equal(checks, 2);
  fireEvent.change(view.getByRole("textbox", { name: "Email" }), {
    target: { value: "someone@example.com" },
  });
  const send = view.getByRole("button", { name: "Email me a sign-in link" });
  ok(!send.hasAttribute("disabled"));
  await act(async () => mock.timers.tick(10_000));
  equal(checks, 2);
});

function tab(
  mock: TestContext["mock"],
  initial: DocumentVisibilityState = "visible",
) {
  let state = initial;
  mock.getter(Document.prototype, "visibilityState", () => state);
  return async (next: DocumentVisibilityState) => {
    state = next;
    await act(async () => {
      document.dispatchEvent(new window.Event("visibilitychange"));
    });
  };
}

test("ISC-143: a definite no is final, even after hiding and showing the tab", async ({
  mock,
}) => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const visibility = tab(mock);
  const log = new Recorder();
  fakeAdapter.on.GET(signInDoorsPath).replyWith({ email: false }, {}, log);
  const view = await openAccount();
  await visibility("hidden");
  await visibility("visible");
  await act(async () => mock.timers.tick(60_000));
  equal(log.requestCount, 1);
  ok(!view.queryByRole("textbox", { name: "Email" }));
  ok(view.getByRole("button", { name: "Continue with Google" }));
});

test("ISC-143: six failures then a yes, with Google and consent intact throughout", async ({
  mock,
}) => {
  mock.timers.enable({ apis: ["setTimeout"] });
  let checks = 0;
  fakeAdapter.on.GET(signInDoorsPath).reply(async (request) => {
    if (++checks <= 6) return FakeHttpResponse.of("", { status: 503 })(request);
    return FakeHttpResponse.of({ email: true, google: true })(request);
  });
  const view = await openAccount();
  fireEvent.click(view.getByRole("checkbox", { name: "I agree" }));
  const google = view.getByRole("button", { name: "Continue with Google" });
  const delays = [1000, 3000, 10_000, 30_000, 30_000, 30_000];
  for (const [i, delay] of delays.entries()) {
    const spread = delay === 30_000 ? 3000 : 0;
    await act(async () => mock.timers.tick(delay - spread - 1));
    equal(checks, i + 1);
    ok(!view.queryByRole("textbox", { name: "Email" }));
    ok(google.isConnected && !google.hasAttribute("disabled"));
    await act(async () => mock.timers.tick(2 * spread + 1));
    equal(checks, i + 2);
  }
  ok(view.getByRole("textbox", { name: "Email" }));
  ok(google.isConnected && !google.hasAttribute("disabled"));
  await act(async () => mock.timers.tick(90_000));
  equal(checks, 7);
});

test("ISC-143, ISC-144: a missing or malformed mail answer cannot hide Google", async ({
  mock,
}) => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const answers = [
    { google: false },
    { email: "false", google: false },
    { email: 1, google: false },
    { email: true, google: false },
  ];
  fakeAdapter.on
    .GET(signInDoorsPath)
    .reply(async (request) => FakeHttpResponse.of(answers.shift()!)(request));
  const view = await openAccount();
  for (const delay of [1000, 3000, 10_000]) {
    ok(!view.queryByRole("textbox", { name: "Email" }));
    ok(!view.queryByText(/Signing in is off/));
    ok(view.getByRole("button", { name: "Continue with Google" }));
    await act(async () => mock.timers.tick(delay));
  }
  ok(view.getByRole("textbox", { name: "Email" }));
  ok(!view.queryByRole("button", { name: /Google/ }));
});

test("ISC-144: failed checks leave the last confirmed sign-in options intact", async ({
  mock,
}) => {
  mock.timers.enable({ apis: ["setTimeout"] });
  let checks = 0;
  fakeAdapter.on.GET(signInDoorsPath).reply(async (request) => {
    checks++;
    if (checks === 1) {
      return FakeHttpResponse.of({ email: true, google: false })(request);
    }
    if (checks === 2) throw new Error("offline");
    if (checks === 3) return FakeHttpResponse.of({ google: true })(request);
    return new Promise<never>(() => {});
  });
  const view = await openAccount();
  const email = view.getByRole("textbox", { name: "Email" });
  const unchanged = () => {
    ok(email.isConnected);
    ok(!view.queryByRole("button", { name: /Google/ }));
  };
  unchanged();

  // A definite reply stops polling. A new service triggers a fresh check on the same form.
  view.rerender(
    <TestProviders path="/account">
      <AccountView service={{ ...accountService }} thisYear={2026} />
    </TestProviders>,
  );
  await act(async () => {});
  equal(checks, 2);
  unchanged();
  await act(async () => mock.timers.tick(1000));
  equal(checks, 3);
  unchanged();
  await act(async () => mock.timers.tick(3000));
  equal(checks, 4);
  await act(async () => mock.timers.tick(10_000));
  unchanged();
});

test("ISC-143: a hung check expires at ten seconds and its late answer cannot undo recovery", async ({
  mock,
}) => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const late = Promise.withResolvers<void>();
  let signal: AbortSignal | null | undefined;
  let checks = 0;
  fakeAdapter.on.GET(signInDoorsPath).reply(async (request) => {
    if (++checks === 1) {
      signal = request.signal;
      await late.promise;
      return FakeHttpResponse.of({ email: false, google: false })(request);
    }
    return FakeHttpResponse.of({ email: true, google: true })(request);
  });
  const view = await openAccount();
  await act(async () => mock.timers.tick(9999));
  equal(checks, 1);
  equal(signal?.aborted, false);
  await act(async () => mock.timers.tick(1));
  equal(signal?.aborted, true);
  equal(checks, 1);
  ok(view.getByRole("button", { name: "Continue with Google" }));
  await act(async () => mock.timers.tick(1000));
  equal(checks, 2);
  ok(view.getByRole("textbox", { name: "Email" }));
  await act(async () => late.resolve());
  ok(view.getByRole("textbox", { name: "Email" }));
  ok(view.getByRole("button", { name: "Continue with Google" }));
});

test("ISC-143: a hidden tab waits, including at mount, and waking it cancels the old wait", async ({
  mock,
}) => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const visibility = tab(mock, "hidden");
  const log = new Recorder();
  fakeAdapter.on.GET(signInDoorsPath).replyWith("", { status: 503 }, log);
  const view = await openAccount();
  equal(log.requestCount, 0);
  await visibility("visible");
  equal(log.requestCount, 1);
  await visibility("hidden");
  await act(async () => mock.timers.tick(90_000));
  equal(log.requestCount, 1);
  await visibility("visible");
  equal(log.requestCount, 2);
  ok(view.getByRole("button", { name: "Continue with Google" }));
  view.unmount();
  await visibility("hidden");
  await visibility("visible");
  await act(async () => mock.timers.tick(90_000));
  equal(log.requestCount, 2);
});

test("ISC-143: hiding or leaving during a request cancels it, with no retries after unmount", async ({
  mock,
}) => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const visibility = tab(mock);
  const pending = Promise.withResolvers<void>();
  const signals: (AbortSignal | null | undefined)[] = [];
  fakeAdapter.on.GET(signInDoorsPath).reply(async (request) => {
    signals.push(request.signal);
    await pending.promise;
    throw new Error("offline");
  });
  const view = await openAccount();
  await visibility("hidden");
  equal(signals[0]?.aborted, true);
  await act(async () => mock.timers.tick(60_000));
  equal(signals.length, 1);
  await visibility("visible");
  equal(signals.length, 2);
  view.unmount();
  equal(signals[1]?.aborted, true);
  await act(async () => pending.resolve());
  await act(async () => mock.timers.tick(60_000));
  equal(signals.length, 2);
});

test("ISC-143: choosing to continue without an account stops the checks", async ({
  mock,
}) => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const log = new Recorder();
  fakeAdapter.on.GET(signInDoorsPath).replyWith("", { status: 503 }, log);
  const view = await openAccount("2018");
  ok(view.getByRole("link", { name: "Keep typing" }));
  await act(async () => mock.timers.tick(60_000));
  equal(log.requestCount, 1);
});

test("ISC-143: leaving the account page cancels a pending retry", async ({
  mock,
}) => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const log = new Recorder();
  fakeAdapter.on.GET(signInDoorsPath).replyWith("", { status: 503 }, log);
  const view = await openAccount();
  view.unmount();
  await act(async () => mock.timers.tick(10_000));
  equal(log.requestCount, 1);
});
