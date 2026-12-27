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

/** The line without sign-in links, cookies, account ids in headers and the names of session files. */
export function hideSecrets(line: string): string {
  return (
    line
      // `/login/<token>?page=<proof>`; not `/auth/login/register-email`, which holds nothing.
      .replace(/(?<!\/auth)(\/login\/)[^\s'"`]+/g, `$1${hidden}`)
      // The value of a `cookie`, `set-cookie` or `x-gutentype-account` header as Node prints an object: in any quotes,
      // with or without color.
      .replace(
        /((?:cookie|x-gutentype-account)['"]?: [^\s'"`]*)(['"`])(?:\\.|(?!\2).)*\2/gi,
        `$1$2${hidden}$2`,
      )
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
