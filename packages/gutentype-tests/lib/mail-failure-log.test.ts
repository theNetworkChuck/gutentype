import { deepEqual, doesNotMatch, equal } from "node:assert/strict";
import { test } from "node:test";
import { format, stripVTControlCharacters } from "node:util";
import { Application } from "@fastr/core";
import { adultSignIn, kMain, startApp, TestContext } from "./server-harness.ts";

const context = new TestContext();
const email = "someone@example.com";
const message = `Delivery refused for "${email}"`;
class CarrierError extends Error {}

for (const [failure, label] of [
  // The carrier's response can also be copied onto the error itself.
  [
    Object.assign(new CarrierError(message), {
      name: message,
      constructor: { name: message },
    }),
    "CarrierError",
  ],
  [new TypeError(message), "TypeError"],
  [message, "Unknown"],
] as const) {
  test(`ISC-141: a failed send logs only the fixed warning and ${label}`, async (t) => {
    const send = t.mock.method(context.mailer, "sendMail", async () => {
      throw failure;
    });
    const lines: string[] = [];
    for (const level of ["debug", "info", "warn", "error"] as const) {
      t.mock.method(console, level, (...args: unknown[]) => {
        lines.push(stripVTControlCharacters(format(...args)));
      });
    }

    const response = await startApp(context.get(Application, kMain))
      .POST("/auth/login/register-email")
      .send(adultSignIn(email));
    equal(send.mock.callCount(), 1);
    equal(response.status, 503);
    doesNotMatch(lines.join("\n"), /someone|example|@|\.com|Delivery refused/i);
    deepEqual(
      lines
        .filter((line) => line.includes("WARN:"))
        .map((line) => line.replace(/^\S+ WARN: /, "")),
      [`A sign-in email was not sent (${label})`],
    );
  });
}
