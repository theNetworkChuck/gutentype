import "./flows.ts"; // First: the flow files read one another.
import { test } from "node:test";
import { deepEqual, equal } from "rich-assert";
import { capture, telling } from "./keys-sync-flows.ts";

const origin = "https://example.com";
const request = (method: string, path: string, more = {}) => ({
  method,
  url: new URL(path, origin).href,
  headers: {},
  body: false,
  ...more,
});

test("ISC-163: what a signed-out browser may ask for", () => {
  for (const each of [
    request("GET", "/read/john/1?verse=3"),
    request("GET", "/assets/main.js"),
    request("GET", "/_/gutentype/spread"),
    request("GET", "/_/gutentype/leaderboard"),
    request("POST", "/_/count/book-finished"),
    request("GET", "/", { headers: { Cookie: "prefs=kraft" } }),
    request("GET", "data:font/woff2;base64,AA"),
  ]) {
    equal(telling(each, origin), null, each.url);
  }
});

test("ISC-163: what would say how a person types, or who they are", () => {
  for (const [each, why] of [
    [request("PUT", "/_/gutentype/keys"), "is a PUT"],
    [request("GET", "/_/gutentype/score"), "asks for an account's records"],
    [request("GET", "/_/gutentype/spread?score=515"), "carries a query"],
    [
      request("POST", "/_/count/book-finished?id=1"),
      "adds to the counter ping",
    ],
    [request("POST", "/_/count/book-finished", { body: true }), "has a body"],
    [request("GET", "https://example.org/a.js"), "goes to another site"],
    [
      request("GET", "/", { headers: { "x-gutentype-account": "a" } }),
      "sends x-gutentype-account",
    ],
    [
      request("GET", "/", { headers: { Cookie: "prefs=kraft; session=a" } }),
      "sends Cookie",
    ],
  ] as const) {
    equal(telling(each, origin), why);
  }
});

test("ISC-163: every hop of a redirect is kept, under the one id Chrome gives it", async () => {
  let hear: (event: { method: string; params: unknown }) => void = () => {};
  const page = {
    listen: (listener: typeof hear) => {
      hear = listener;
      return () => {};
    },
    call: async () => ({}),
  };
  const { sent } = await capture({ page: page as never });
  for (const headers of [{ Cookie: "session=a" }, {}]) {
    hear({
      method: "Network.requestWillBeSentExtraInfo",
      params: { requestId: "1", headers },
    });
  }
  deepEqual(
    [...sent.values()].map((each) => telling(each, origin)),
    ["sends Cookie", null],
  );
});
