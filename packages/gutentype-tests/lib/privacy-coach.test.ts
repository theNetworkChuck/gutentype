/*
 * ISC-210: `/privacy` says what the coach keeps, where, and when it goes: the drills, the chosen mark and the week's goal
 * stay in the browser; a verse in a browser is one account's or the signed-out browser's; a stop is capped when a verse
 * is measured and the timings are stored as typed. The server draws every sentence of it.
 */
import { equal, match } from "node:assert/strict";
import { test } from "node:test";
import { Application } from "@fastr/core";
import { privacyCopy } from "@gutentype/content";
import { stopMs } from "@gutentype/engine";
import { load } from "cheerio";
import { kMain, startApp, TestContext, viaProxy } from "./server-harness.ts";

const context = new TestContext();

const says: Readonly<Record<string, readonly RegExp[]>> = {
  "If you never sign in": [
    /This browser also keeps the result of each drill you do in Learn/,
    /the mark you choose for the next chapter \(accuracy or speed\), and your goal for the week/,
    /None of the three is ever sent to our server/,
    /every verse in this browser belongs to one account, or to the browser while nobody is signed in/,
    /a pause of more than five seconds before a key counts as five seconds/,
    /The timing of each key is stored as you typed it/,
  ],
  "If you sign in": [
    /Your drill results, the mark you chose and your goal for the week are kept under your account's id in the browser you used, and nowhere else/,
    /Only the minutes you spend in a drill go to your account/,
    /Signing out with the button deletes all three from that browser, and so does deleting your account there/,
  ],
  "Deleting your account": [
    /So are the drill results, the chosen mark and the goal for the week kept there for you/,
  ],
};

test("ISC-210: the privacy copy says what the coach keeps, where, and when it goes", () => {
  for (const [heading, phrases] of Object.entries(says)) {
    const text = privacyCopy.sections
      .find((section) => section.heading === heading)!
      .paragraphs.join(" ");
    for (const phrase of phrases) match(text, phrase);
  }
  equal(stopMs, 5000); // The five seconds the page names.
});

test("ISC-210: the server draws those sentences on /privacy", async () => {
  let call = startApp(context.get(Application, kMain)).GET("/privacy");
  for (const [name, value] of Object.entries(viaProxy)) {
    call = call.header(name, value);
  }
  const $ = load(await (await call.send()).body.text());
  const text = $("[data-gt=page]").text();
  for (const phrase of Object.values(says).flat()) match(text, phrase);
});
