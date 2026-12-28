import { equal, ok } from "node:assert/strict";
import { afterEach, test } from "node:test";
import { fakeAdapter, FakeHttpResponse, Recorder } from "@fastr/fetch";
import { signInDoorsPath } from "@gutentype/content";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { TestProviders } from "../providers.test-helper.tsx";
import { AccountView } from "./AccountView.tsx";

afterEach(() => {
  cleanup();
  fakeAdapter.reset();
});

async function openAccount() {
  const view = render(
    <TestProviders path="/account">
      <AccountView thisYear={2026} />
    </TestProviders>,
  );
  await act(async () => {}); // Let the first availability request settle.
  fireEvent.change(view.getByRole("textbox", { name: "Birth year" }), {
    target: { value: "1990" },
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

test("a server that says mail is off is not asked again", async ({ mock }) => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const log = new Recorder();
  fakeAdapter.on.GET(signInDoorsPath).replyWith({ email: false }, {}, log);
  const view = await openAccount();
  await act(async () => mock.timers.tick(10_000));
  equal(log.requestCount, 1);
  ok(!view.queryByRole("textbox", { name: "Email" }));
});

test("a second failure leaves Google available without polling", async ({
  mock,
}) => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const log = new Recorder();
  fakeAdapter.on.GET(signInDoorsPath).replyWith("", { status: 503 }, log);
  const view = await openAccount();
  await act(async () => mock.timers.tick(1000));
  await act(async () => mock.timers.tick(10_000));
  equal(log.requestCount, 2);
  ok(!view.queryByRole("textbox", { name: "Email" }));
  ok(view.getByRole("button", { name: "Continue with Google" }));
});

test("leaving the account page cancels a pending retry", async ({ mock }) => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const log = new Recorder();
  fakeAdapter.on.GET(signInDoorsPath).replyWith("", { status: 503 }, log);
  const view = await openAccount();
  view.unmount();
  await act(async () => mock.timers.tick(10_000));
  equal(log.requestCount, 1);
});
