import { injectable } from "@fastr/invert";
import { mailNotSent } from "@gutentype/server/lib/mail.ts";
import { normalizeEmail } from "@gutentype/server/lib/signin.ts";
import { Env } from "@keybr/config";
import { Logger } from "@keybr/logger";

// The server depends on this package. The binding test checks this shape against its mail interface.
type Message = {
  readonly from?: string;
  readonly to: string;
  readonly subject: string;
  readonly text?: string;
  readonly html?: string;
};

function listsRecipient(addresses: unknown, recipient: string): boolean {
  return (
    Array.isArray(addresses) &&
    addresses.some(
      (address) =>
        typeof address === "string" && normalizeEmail(address) === recipient,
    )
  );
}

// This swap runs only on the server. The browser must not contain the original sender either.
// replacementAbsent = "Unable to send email:"
@injectable()
export class CloudflareMailer {
  static readonly replacementMarker = "GutentypeCloudflareMailer";

  async sendMail({ from, to, subject, text, html }: Message): Promise<void> {
    const account = Env.getString("MAIL_ACCOUNT", "").trim();
    const key = Env.getString("MAIL_KEY", "").trim();
    const address = Env.getString("MAIL_FROM_ADDRESS", "").trim();
    const name = Env.getString("MAIL_FROM_NAME", "").trim();
    if (!/^[a-zA-Z0-9_-]+$/.test(account) || !key || !address) {
      throw mailNotSent();
    }

    let status: number | undefined;
    let code: number | undefined;
    try {
      const response = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${account}/email/sending/send`,
        {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(15_000),
          headers: {
            "Authorization": `Bearer ${key}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: from ?? (name ? { address, name } : address),
            to,
            subject,
            text,
            html,
          }),
        },
      );
      status = response.status;
      const reply = await response.json();
      if (response.ok) {
        const result = reply.result ?? reply;
        const recipient = normalizeEmail(to);
        // HTTP 200 accepts the request, but a particular address can still be dropped.
        // A queued message is accepted even if nothing has been delivered yet.
        if (
          (reply.success ?? !reply.errors?.length) === true &&
          typeof result.message_id === "string" &&
          result.message_id.trim() &&
          !listsRecipient(result.permanent_bounces, recipient) &&
          !listsRecipient(result.suppressed_recipients, recipient)
        ) {
          return;
        }
      }
      const errors: unknown = reply?.errors;
      if (Array.isArray(errors)) {
        code = errors.find((error) => Number.isSafeInteger(error?.code))?.code;
      }
    } catch {
      // A transport or parsing error can quote the request. Never log it or attach it as a cause.
    }
    if (Number.isInteger(status)) {
      if (code === undefined) {
        Logger.warn("Cloudflare email send failed (HTTP %d)", status);
      } else {
        Logger.warn(
          "Cloudflare email send failed (HTTP %d, code %d)",
          status,
          code,
        );
      }
    }
    throw mailNotSent();
  }
}

// Keybr's MailModule imports this name from the module replaced at bundle time.
export { CloudflareMailer as MailgunMailer };
