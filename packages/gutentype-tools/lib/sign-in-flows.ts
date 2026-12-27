import { setTimeout as delay } from "node:timers/promises";
import { type Flow } from "./flows.ts";

/** ISC-126, in a real browser: what its server side proves is in gutentype-tests/lib/double-press.test.ts. */
export const signInFlows: readonly Flow[] = [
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
];
