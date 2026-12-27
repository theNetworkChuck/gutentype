import { siteName } from "@gutentype/content";
import { renderToStaticMarkup } from "react-dom/server";

/**
 * `GET /login/{token}`: one button that POSTs the token back (CONTRACTS § 5). Opening the link signs nobody in, so a
 * mail scanner that prefetches it cannot use it up. A standalone page with no scripts: the browser app does not
 * mount here, and nothing on the page loads from anywhere.
 *
 * Its referrer policy names the site and never this address, so the token is in no referrer (ISC-96). `no-referrer`
 * would hide it too, but then the browser posts the form with `Origin: null`, and `assertSameOrigin` refuses it.
 *
 * The button's own address adds the proof that this browser opened this page, for a double press (double-press.ts).
 */
export function renderSignInConfirm(
  token: string,
  proof: string | null = null,
): string {
  const action = `/login/${encodeURIComponent(token)}`;
  const press = proof != null ? `${action}?page=${proof}` : undefined;
  return (
    "<!DOCTYPE html>" +
    renderToStaticMarkup(
      <html lang="en">
        <head>
          <meta charSet="UTF-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <meta name="robots" content="noindex" />
          <meta name="referrer" content="strict-origin" />
          <title>{`Sign in · ${siteName}`}</title>
          <style>
            {"*{box-sizing:border-box}" +
              "body{margin:0;min-height:100vh;background:#1B1917;color:#ECE6D4;font:400 16px/1.5 system-ui,-apple-system,sans-serif}" +
              "header{border-bottom:2.5px solid #BCB49E;padding:12px 24px}" +
              "header a{display:inline-flex;flex-direction:column;justify-content:center;gap:3px;min-height:40px;box-sizing:border-box;color:inherit;text-decoration:none}" +
              ".brand-big{font:700 24px/1 system-ui,-apple-system,sans-serif;color:#F0A119}" +
              ".brand-sm{font:600 12px/1 ui-monospace,Menlo,monospace;color:#ECE6D4}" +
              "main{max-width:30rem;margin:2.5rem auto;padding:0 16px}" +
              ".card{position:relative;padding:24px;border:1.5px solid #BCB49E;border-radius:5px;background:#23221F}" +
              ".card::before,.card::after{content:'';position:absolute;width:14px;height:14px;border:2.5px solid #4FE3EA}" +
              ".card::before{left:-5px;top:-5px;border-right:0;border-bottom:0}" +
              ".card::after{right:-5px;bottom:-5px;border-left:0;border-top:0}" +
              "h1{margin:0 0 12px;font:700 28px/1.15 system-ui,-apple-system,sans-serif;color:#F0A119}" +
              "p{margin:0 0 20px;color:#ECE6D4}" +
              "button{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:10px 18px;" +
              "border:1.5px solid #BCB49E;border-radius:3px;background:#F0A119;color:#1E1F21;" +
              "font:600 13px/1 ui-monospace,Menlo,monospace;letter-spacing:.08em;text-transform:uppercase;cursor:pointer}" +
              "button:focus-visible,header a:focus-visible{outline:3px solid #ECE6D4;outline-offset:2px}"}
          </style>
        </head>
        <body>
          <header>
            <a href="/" aria-label="Gutentype by NetworkChuck">
              <span className="brand-big">{siteName}</span>
              <span className="brand-sm">by NetworkChuck</span>
            </a>
          </header>
          <main>
            <div className="card">
              <h1>{`Sign in to ${siteName}`}</h1>
              <p>Press the button to finish signing in on this device.</p>
              <form method="post" action={action}>
                <button type="submit" formAction={press}>
                  Sign in
                </button>
              </form>
            </div>
          </main>
        </body>
      </html>,
    )
  );
}
