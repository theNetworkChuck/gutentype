/* eslint-disable n/no-extraneous-import -- transitive via @keybr/pages-server; package.json is frozen. */
import { siteName } from "@gutentype/content";
import { StylesheetAssets } from "@keybr/assets";
import { staticTheme, ThemePrefs, useTheme } from "@keybr/themes";
import { type ReactNode } from "react";

export type ErrorDetails = {
  readonly status: number;
  readonly message: string;
  readonly expose: boolean;
  readonly description?: string | null;
  readonly theme?: ThemePrefs | null;
};

export function inspectError(err: Error): ErrorDetails | null {
  if (err != null && typeof err === "object" && "message" in err) {
    const {
      message,
      status = 500,
      expose = false,
      description = null,
      theme = null,
    } = err as any;
    return {
      status,
      message,
      expose,
      description,
      theme,
    };
  }
  return null;
}

/*
 * Replaces `@keybr/pages-server/lib/ErrorPage.tsx` at bundle time (keybr-replacements.json, ISC-74, ISC-82, ISC-94).
 * Renders the server's error page in the ink look (Night and Kraft via ThemePrefs) with the Gutentype wordmark
 * linking only to `/`, and a single "Start over" link home.
 */
export function ErrorPage({
  error,
}: {
  readonly error: ErrorDetails;
}): ReactNode {
  const fallbackTheme = useTheme();
  const theme = error.theme != null ? staticTheme(error.theme) : fallbackTheme;

  return (
    <html lang="en" {...ThemePrefs.dataAttributes(theme)}>
      <head>
        <meta charSet="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{`${error.status} - ${error.message} · ${siteName}`}</title>
        <StylesheetAssets entrypoint="browser" />
      </head>
      <body>
        <div className="gt-layout">
          <header className="gt-mast">
            <div className="gt-mast__in">
              <a
                className="gt-wordmark"
                href="/"
                aria-label="Gutentype by NetworkChuck"
              >
                <span className="gt-brand">
                  <span className="gt-brand__big">{siteName}</span>
                  <span className="gt-brand__small">by NetworkChuck</span>
                </span>
              </a>
            </div>
          </header>

          <div className="gt-band gt-screen">
            <div className="gt-wrap">
              <div>
                <p className="gt-kicker">Error {error.status}</p>
                <h1 className="gt-band__title">
                  {error.status} - {error.message}
                </h1>
              </div>
            </div>
          </div>

          <main className="gt-layout__main gt-main">
            <div className="gt-wrap">
              <section
                className="gt-card gt-stack"
                style={{ maxInlineSize: "38rem", padding: "22px" }}
              >
                <p className="gt-lead">{getDescription(error)}</p>
                <div>
                  <a className="gt-btn gt-btn--main" href="/">
                    Start over
                  </a>
                </div>
              </section>
            </div>
          </main>
        </div>
      </body>
    </html>
  );
}

ErrorPage.displayName = "GutentypeErrorPage";
export const replacementAbsent = "The page you are looking for does not exist.";

function getDescription(error: ErrorDetails): ReactNode {
  const { status, message, description } = error;
  if (description) {
    return description;
  }
  switch (status) {
    case 400:
      return "Request contained invalid data or parameters.";
    case 403:
      return "You cannot access this page.";
    case 404:
      return "The page you are looking for is not here.";
    case 500:
      return "Something is wrong with our server. Please try again later.";
  }
  return message;
}
