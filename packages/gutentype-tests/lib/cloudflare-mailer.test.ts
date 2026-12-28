import { deepEqual, equal, ok, rejects } from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { ApplicationError } from "@fastr/errors";
import { Container } from "@fastr/invert";
import { MailgunMailer } from "@gutentype/server/lib/cloudflare-mailer.ts";
import { signInMessage } from "@gutentype/server/lib/signin.ts";
import { Mailer } from "@keybr/server/lib/app/mail/types.ts";

const settings = {
  MAIL_ACCOUNT: "test-account",
  MAIL_KEY: "test-key-not-real",
  MAIL_FROM_ADDRESS: "signin@example.com",
  MAIL_FROM_NAME: "Example",
};
const message = signInMessage({
  email: "reader@example.com",
  link: "https://example.com/login/test",
});
const endpoint =
  "https://api.cloudflare.com/client/v4/accounts/test-account/email/sending/send";

// Use the very binding Keybr's MailModule makes. Only the HTTP transport is fake.
function sender(t: TestContext, respond: () => Response) {
  Object.assign(process.env, settings);
  let lines = 0;
  for (const name of ["debug", "info", "log", "warn", "error"] as const) {
    t.mock.method(console, name, () => lines++);
  }
  t.after(() => equal(lines, 0, "the sender must not log mail or credentials"));

  const requests: Request[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push(new Request(input, init));
      return respond();
    },
  );
  const container = new Container();
  container.bind(Mailer).to(MailgunMailer);
  return { mailer: container.get(Mailer), requests };
}

test("ISC-137: one authenticated Cloudflare POST carries the sign-in link unchanged", async (t) => {
  const { mailer, requests } = sender(t, () =>
    Response.json({ success: true, result: { message_id: "sent" } }),
  );
  await mailer.sendMail(message);
  equal(requests.length, 1);
  const [request] = requests;
  equal(request.url, endpoint);
  equal(request.method, "POST");
  equal(request.redirect, "error");
  ok(request.headers.get("authorization") === `Bearer ${settings.MAIL_KEY}`);
  equal(request.headers.get("content-type"), "application/json");
  deepEqual(await request.json(), {
    from: {
      address: settings.MAIL_FROM_ADDRESS,
      name: settings.MAIL_FROM_NAME,
    },
    ...message,
  });
});

test("an explicit sender, text and HTML reach only the account's send endpoint", async (t) => {
  const { mailer, requests } = sender(t, () =>
    Response.json({ message_id: "sent" }),
  );
  const both = {
    ...message,
    from: "other@example.com",
    html: "<p>Sign in</p>",
  };
  await mailer.sendMail(both);
  deepEqual(
    requests.map((r) => r.url),
    [endpoint],
  );
  deepEqual(await requests[0].json(), both);
});

test("a sender name is optional", async (t) => {
  const { mailer, requests } = sender(t, () =>
    Response.json({ message_id: "sent" }),
  );
  delete process.env.MAIL_FROM_NAME;
  await mailer.sendMail(message);
  deepEqual(await requests[0].json(), {
    from: settings.MAIL_FROM_ADDRESS,
    ...message,
  });
});

function notSent(error: unknown): boolean {
  ok(error instanceof ApplicationError);
  equal(error.status, 503);
  equal(error.message, "The email could not be sent.");
  deepEqual(error.body, { error: { message: error.message } });
  equal(error.cause, undefined);
  return true;
}

// Cloudflare reports each recipient's outcome separately, even on HTTP 200.
const accepted = {
  message_id: "sent",
  delivered: [],
  queued: [],
  permanent_bounces: [],
  suppressed_recipients: [],
};

for (const field of ["permanent_bounces", "suppressed_recipients"]) {
  test(`a 200 with the recipient in ${field} gives the fixed refusal`, async (t) => {
    const { mailer, requests } = sender(t, () =>
      Response.json({
        success: true,
        errors: [],
        messages: [],
        result: {
          ...accepted,
          [field]: ["other@example.com", message.to.toUpperCase()],
        },
      }),
    );
    await rejects(mailer.sendMail(message), notSent);
    equal(requests.length, 1);
  });
}

for (const [name, outcome] of Object.entries({
  delivered: { delivered: [message.to] },
  queued: { queued: [message.to] },
  accepted: {},
})) {
  test(`a message ${name} for this recipient succeeds despite other refusals`, async (t) => {
    const { mailer, requests } = sender(t, () =>
      Response.json({
        success: true,
        errors: [],
        messages: [],
        result: {
          ...accepted,
          ...outcome,
          permanent_bounces: ["another@example.com"],
          suppressed_recipients: ["other@example.com"],
        },
      }),
    );
    await mailer.sendMail(message);
    equal(requests.length, 1);
  });
}

test("a delivered result with success true and the reference's code-zero example succeeds", async (t) => {
  const { mailer } = sender(t, () =>
    Response.json({
      success: true,
      errors: [{ code: 0, message: "string" }],
      messages: [{ code: 0, message: "string" }],
      result: { ...accepted, delivered: [message.to] },
    }),
  );
  await mailer.sendMail(message);
});

for (const [name, respond] of Object.entries({
  "setup pending (409, 10206)": () =>
    Response.json(
      { success: false, errors: [{ code: 10206 }] },
      { status: 409 },
    ),
  "a refusal quoting the address": () =>
    new Response(message.to, { status: 401, statusText: message.to }),
  "an unsuccessful API result": () =>
    Response.json({ success: false, result: { message_id: "ignored" } }),
  "an API error on a 200": () =>
    Response.json({ errors: [{ message: message.to }], message_id: "ignored" }),
  "a missing message ID": () => Response.json({ success: true, result: {} }),
  "a malformed reply": () => new Response(message.to),
  "a transport error quoting the request": () => {
    throw new Error(`${message.to} ${settings.MAIL_KEY}`);
  },
})) {
  test(`${name} gives only the fixed refusal, without retries or fallback`, async (t) => {
    const { mailer, requests } = sender(t, respond);
    await rejects(mailer.sendMail(message), notSent);
    deepEqual(
      requests.map((r) => r.url),
      [endpoint],
    );
  });
}

test("missing settings or an invalid account path send nothing", async (t) => {
  const { mailer, requests } = sender(t, () =>
    Response.json({ message_id: "sent" }),
  );
  for (const name of [
    "MAIL_ACCOUNT",
    "MAIL_KEY",
    "MAIL_FROM_ADDRESS",
  ] as const) {
    process.env[name] = " ";
    await rejects(mailer.sendMail(message), notSent);
    process.env[name] = settings[name];
  }
  process.env.MAIL_ACCOUNT = "../other";
  await rejects(mailer.sendMail(message), notSent);
  equal(requests.length, 0);
});
