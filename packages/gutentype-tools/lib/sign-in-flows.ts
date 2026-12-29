import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { signInDoorsPath } from "@gutentype/content";
import { type Flow } from "./flows.ts";

/** Keep the original button in view throughout both failures. A reload loses this check too. */
const watchGoogle = `(() => {
  const google = [...document.querySelectorAll("button")].find(b => b.textContent === "Continue with Google");
  const shown = () => google?.isConnected && google.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  let stayed = shown();
  const look = () => { stayed &&= shown(); };
  const frame = () => {
    look();
    requestAnimationFrame(frame);
  };
  frame();
  new MutationObserver(look).observe(document, { childList: true, subtree: true });
  window.gtGoogleStayed = () => stayed && shown() && !google.disabled;
})()`;

export const signInFlows: readonly Flow[] = [
  {
    id: "sign-in-mail-retry",
    address: "/account",
    reach:
      "Give a birth year and agree while the first two checks for email sign-in fail.",
    can: "Use Google while waiting, then sign in by email on the same page.",
    proof:
      "Google stays visible through two failed checks. Only the third answer enables email, with consent still checked and no reload.",
    fresh: true,
    run: async (visit, out) => {
      const { page, width } = visit;
      const checks: string[] = [];
      const stop = page.listen(({ method, params }) => {
        if (method === "Fetch.requestPaused") checks.push(params.requestId);
      });
      await page.call("Fetch.enable", {
        patterns: [{ urlPattern: visit.url(signInDoorsPath) }],
      });
      try {
        await visit.goTo("/account");
        await page.click('document.querySelector("main input")');
        await visit.typeKeys([..."1990"]);
        await visit.pressButton("Continue");
        await visit.sees("Continue with Google");
        await page.evaluate(watchGoogle);
        await page.click('document.querySelector("main input[type=checkbox]")');

        // Hold each answer until we have seen the form without the email field.
        const email = 'document.querySelector("main input[type=email]")';
        for (let i = 0; i < 3; i++) {
          for (let n = 0; n < 120 && !checks[i]; n++) await delay(50);
          if (!checks[i]) throw new Error(`Missing sign-in check ${i + 1}`);
          if (
            !(await page.evaluate(`window.gtGoogleStayed?.() && !${email}`))
          ) {
            throw new Error("Expected only Google while waiting for email");
          }
          if (i < 2) {
            await page.call("Fetch.fulfillRequest", {
              requestId: checks[i],
              responseCode: 503,
            });
          }
        }
        await writeFile(
          join(out, `sign-in-mail-retry-waiting-${width}.png`),
          await page.screenshot({ full: true }),
        );
        await page.call("Fetch.fulfillRequest", {
          requestId: checks[2],
          responseCode: 200,
          responseHeaders: [
            { name: "Content-Type", value: "application/json" },
          ],
          body: Buffer.from(
            JSON.stringify({ email: true, google: true }),
          ).toString("base64"),
        });
        await visit.check(
          "email appears on the same page with Google still available and consent intact",
          `${email}?.checkVisibility() && window.gtGoogleStayed?.() && document.querySelector("main input[type=checkbox]").checked`,
        );
        if (checks.length !== 3)
          throw new Error(`Got ${checks.length} sign-in checks`);
      } finally {
        stop();
        await page.call("Fetch.disable");
      }
    },
  },
  {
    id: "sign-in-double-press",
    address: "/login/{token}",
    reach: "Press Sign in twice, fast, on a good link.",
    can: "End signed in, as after one press.",
    proof:
      "Two presses within 100 ms both reach the server, and the account page opens signed in with no error text.",
    fresh: true,
    signsIn: true,
    run: async (visit) => {
      const { page } = visit;
      await visit.goTo(`/login/${visit.token}`);
      const { x, y } = await page.evaluate<{ x: number; y: number }>(`(() => {
        const { left, top, width, height } = document.querySelector("form button").getBoundingClientRect();
        return { x: left + width / 2, y: top + height / 2 };
      })()`);
      const posts: number[] = [];
      await page.call("Network.enable");
      // As far from the server as a person is; a local one answers before the second press.
      await page.call("Network.emulateNetworkConditions", {
        offline: false,
        latency: 200,
        downloadThroughput: -1,
        uploadThroughput: -1,
      });
      const stop = page.listen(({ method, params }) => {
        if (
          method === "Network.requestWillBeSent" &&
          params.request.method === "POST"
        ) {
          posts.push(params.timestamp * 1000);
        }
      });
      try {
        const press = (clickCount: number) =>
          Promise.all(
            ["mousePressed", "mouseReleased"].map((type) =>
              page.call("Input.dispatchMouseEvent", {
                type,
                x,
                y,
                button: "left",
                clickCount,
              }),
            ),
          );
        // Chrome makes one request of presses closer than this; from here on it drops the first and sends a second.
        const first = press(1);
        await delay(50);
        await Promise.all([first, press(2)]);
        // Until the account or a refusal is drawn, however long the pages take; `sees` then says which it was.
        await page.until(
          `/Signed in as|Invalid sign-in link/i.test(document.body?.innerText ?? "")`,
        );
        await visit.sees("Signed in as");
      } finally {
        stop();
      }
      const [first, second] = posts;
      if (posts.length !== 2 || second - first > 100) {
        throw new Error(
          `Not so: two presses within 100 ms (${posts.length} sent, ${Math.round(second - first)} ms apart)`,
        );
      }
      if (
        await page.evaluate<boolean>(
          `/\\b(403|error|invalid)\\b/i.test(document.body.innerText)`,
        )
      ) {
        throw new Error("Not so: the page shows no error text");
      }
    },
  },
  {
    id: "sign-in-slow-network",
    address: "/login/{token}",
    reach: "Press Sign in twice on a good link, on a slow network.",
    can: "Read words the whole time, and end signed in.",
    proof:
      "With 1.5 s to the server and presses 700 ms apart, the account page is never blank for half a second, and ends signed in.",
    fresh: true,
    signsIn: true,
    run: async (visit) => {
      const { page } = visit;
      await visit.goTo(`/login/${visit.token}`);
      const { x, y } = await page.evaluate<{ x: number; y: number }>(`(() => {
        const { left, top, width, height } = document.querySelector("form button").getBoundingClientRect();
        return { x: left + width / 2, y: top + height / 2 };
      })()`);
      // On the page that comes next: the longest time without a word, once it has shown its first ones.
      await page.call("Page.addScriptToEvaluateOnNewDocument", {
        source: `(() => {
          let wordsAt = null;
          window.longestBlankMs = 0;
          setInterval(() => {
            const now = performance.now();
            if (document.body?.innerText.trim()) wordsAt = now;
            else if (wordsAt != null) window.longestBlankMs = Math.max(window.longestBlankMs, now - wordsAt);
          }, 50);
        })()`,
      });
      await page.call("Network.enable");
      await page.call("Network.emulateNetworkConditions", {
        offline: false,
        latency: 1500,
        downloadThroughput: -1,
        uploadThroughput: -1,
      });
      const press = () =>
        Promise.all(
          ["mousePressed", "mouseReleased"].map((type) =>
            page.call("Input.dispatchMouseEvent", {
              type,
              x,
              y,
              button: "left",
              clickCount: 1,
            }),
          ),
        );
      const first = press();
      await delay(700);
      await Promise.all([first, press()]);
      await page.until(
        `/Signed in as|Invalid sign-in link/i.test(document.body?.innerText ?? "")`,
        40_000,
      );
      await visit.sees("Signed in as");
      const blank = await page.evaluate<number>("window.longestBlankMs");
      if (blank > 500) {
        throw new Error(
          `Not so: the page always shows words (blank for ${Math.round(blank)} ms)`,
        );
      }
    },
  },
];
