import { injectable } from "@fastr/invert";
import { mailNotSent } from "@gutentype/server/lib/mail.ts";
import { Env } from "@keybr/config";

// The server depends on this package. The binding test checks this shape against its mail interface.
type Message = {
  readonly from?: string;
  readonly to: string;
  readonly subject: string;
  readonly text?: string;
  readonly html?: string;
};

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
      if (response.ok) {
        const reply = await response.json();
        const id = reply.result?.message_id ?? reply.message_id;
        if (
          reply.success !== false &&
          !reply.errors?.length &&
          typeof id === "string" &&
          id.trim()
        ) {
          return;
        }
      } else {
        await response.body?.cancel();
      }
    } catch {
      // A transport or parsing error can quote the request. Never log it or attach it as a cause.
    }
    throw mailNotSent();
  }
}

// Keybr's MailModule imports this name from the module replaced at bundle time.
export { CloudflareMailer as MailgunMailer };
