import { formatWithOptions, inspect } from "node:util";
import {
  ConsoleTransport,
  Logger,
  type Message,
  type Transport,
} from "@keybr/logger";

/*
 * Keybr's error handler logs the address and every header of a request that failed, and an error from the session store
 * names the session's file. So a line could carry a sign-in link that still works, or a session anyone could use. What
 * the server logs goes through here first.
 */

const hidden = "[hidden]";

// A header that carries a credential or the account’s id, by name; a name may follow a line break that was printed as `\n`.
const secretName =
  /(?<=^|[^\w-]|\\n)(?:(?:[\w-]+-)?(?:cookie2?|authorization|api_?key)|[\w-]+-(?:token|key|secret|password|auth|jwt-assertion)|x-gutentype-account)/
    .source;
const quoted = /(?:'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`)/
  .source;
const anyQuoted = new RegExp(quoted, "g");
const separator = /['"]?[^\s'"`:=,]*\s*(?::|=>|,)\s*/.source;
const color = /[^\s'"`[]*(?:\[\d+m)?/.source;
const list = `\\[(?:[^'"\`\\]]|${quoted})*`;

// As Node prints an object, a list of values or a map, and as JSON: in any quotes, with or without color.
const printedHeader = new RegExp(
  `(${secretName}${separator})(${color}${quoted}|${list})`,
  "gi",
);

// As it goes over the wire, up to the end of its line.
const sentHeader = new RegExp(
  `(${secretName}:[ \\t]*)${/[\w=+/.~-][^\\\r\n'"`]*/.source}`,
  "gi",
);

/** The line without sign-in links, credentials and account ids in headers and the names of session files. */
export function hideSecrets(line: string): string {
  return (
    line
      // `/login/<token>?page=<proof>`; not `/auth/login/register-email`, which holds nothing.
      .replace(/(?<!\/auth)(\/login\/)[^\s'"`]+/g, `$1${hidden}`)
      .replace(
        printedHeader,
        (_, name: string, value: string) =>
          name + value.replace(anyQuoted, (s) => s[0] + hidden + s[0]),
      )
      .replace(sentHeader, `$1${hidden}`)
      // `<data>/sessions/ab/cdef…`: the two parts together are the session's id.
      .replace(/([/\\]sessions[/\\])[^\s'"`]+/g, `$1${hidden}`)
  );
}

const print = new ConsoleTransport();

/** Keybr's console log, printed as before but for `hideSecrets`. */
export const hidingTransport: Transport = {
  append({ err, format, args, ...rest }: Message): void {
    const options = { colors: Boolean(process.stdout.isTTY) };
    const text = formatWithOptions(options, format, ...args);
    const line = err == null ? text : `${text}\n${inspect(err, options)}`;
    print.append({
      ...rest,
      err: null,
      format: "%s",
      args: [hideSecrets(line)],
    });
  },
};

// When the server's code loads, before it takes a request.
Logger.configure({ transports: [hidingTransport] });
