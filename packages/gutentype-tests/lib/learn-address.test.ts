/*
 * Learn lives at `/learn` since the front page became the whole-Bible challenge (ISC-98). Its old address `/index` still
 * lands on it, in every language, and the front page links to it before the browser app is there.
 */
import { equal } from "node:assert/strict";
import { test } from "node:test";
import { Application } from "@fastr/core";
import { load } from "cheerio";
import {
  findUser,
  kMain,
  startApp,
  TestContext,
  viaProxy,
} from "./server-harness.ts";

const { GutentypeHome } = await import("@gutentype/pages");
const { FakeSettingsContext } = await import("@keybr/settings");
const { createElement } = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
const { MemoryRouter } = await import("react-router");

const context = new TestContext();

async function get(path: string, as: string | null = null) {
  const request = startApp(context.get(Application, kMain));
  if (as != null) {
    await request.become((await findUser(as)).id!);
  }
  let call = request.GET(path);
  for (const [k, v] of Object.entries(viaProxy)) {
    call = call.header(k, v);
  }
  return await call.send();
}

for (const [old, now] of [
  ["/index", "/learn"],
  ["/de/index", "/de/learn"],
  ["/pt-br/index?a=1&b=2", "/pt-br/learn?a=1&b=2"],
]) {
  test(`${old} goes to ${now}`, async () => {
    const response = await get(old);
    equal(response.status, 301);
    equal(response.headers.get("Location"), now);
    equal((await get(now)).status, 200);
  });
}

const learnLink = "[data-gt=learn-link]";

test("the front page links to Learn before the app is there, in the app's own words", async () => {
  const $ = load(await (await get("/")).body.text());
  // What the app draws first: it does not know yet whether the person is new.
  const app = load(
    renderToStaticMarkup(
      createElement(FakeSettingsContext, {
        children: createElement(
          MemoryRouter,
          null,
          createElement(GutentypeHome),
        ),
      }),
    ),
  );
  app("a").removeAttr("data-discover"); // The router's own mark on its links.
  equal($(learnLink).length, 1);
  equal($.html(learnLink), app.html(learnLink));
  equal($(`${learnLink} a`).attr("href"), "/learn");
});

test("the link keeps the language", async () => {
  const $ = load(await (await get("/de")).body.text());
  equal($(`${learnLink} a`).attr("href"), "/de/learn");
});

test("signed in with nothing typed, the front page points a new person at Learn", async () => {
  const $ = load(await (await get("/", "user1@keybr.com")).body.text());
  equal($(`${learnLink} a`).text(), "Start with Learn");
});
