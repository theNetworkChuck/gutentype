import { equal, match } from "node:assert/strict";
import { test } from "node:test";
import { Application } from "@fastr/core";
import { gutentypeRouteTable } from "@gutentype/pages";
import { load } from "cheerio";
import { kMain, startApp, TestContext, viaProxy } from "./server-harness.ts";

const context = new TestContext();

test("ISC-164: the browser owns /leaderboard exactly once", () => {
  const routes = gutentypeRouteTable.filter(
    ({ path }) => path === "/leaderboard",
  );
  equal(routes.length, 1);
  equal(routes[0].page.title.defaultMessage, "Leaderboard");
});

for (const path of ["/leaderboard", "/de/leaderboard"]) {
  test(`ISC-164: ${path} serves the all-time leaderboard before scripts run`, async () => {
    const request = startApp(context.get(Application, kMain));
    const call = request.GET(path);
    for (const [header, value] of Object.entries(viaProxy)) {
      call.header(header, value);
    }
    const response = await call.send();
    equal(response.status, 200);
    const $ = load(await response.body.text());
    equal($("title").text(), "Leaderboard · Gutentype");
    equal($("main h1").text(), "Best scores ever");
    match($("main").text(), /Berean Standard Bible/);
    equal($("script#page-data").length, 1);
  });
}
