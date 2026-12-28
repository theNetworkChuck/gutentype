/*
 * ISC-109: a share link reads the same on the server, in the picture and in the browser, whichever build made it. Early
 * links gave the accuracy as a fraction, and any number of a link may have decimals. Nothing in a link can put markup or
 * script into the page or the picture.
 */
import { deepEqual, equal, match, ok } from "node:assert/strict";
import { test } from "node:test";
import { Application } from "@fastr/core";
import { shareSvg } from "@gutentype/server";
import {
  parseShareCard as parseOnServer,
  shareLines,
} from "@gutentype/server/lib/share.ts";
import { load } from "cheerio";
import { read } from "./read-lane.ts";
import { kMain, startApp, TestContext, viaProxy } from "./server-harness.ts";

const context = new TestContext();

async function get(path: string) {
  let call = startApp(context.get(Application, kMain)).GET(path);
  for (const [k, v] of Object.entries(viaProxy)) {
    call = call.header(k, v);
  }
  return await call.send();
}

const fields = {
  pack: "bsb",
  book: "john",
  wpm: "72",
  acc: "97",
  date: "2026-11-02",
};
const link = (changes: Record<string, string> = {}) =>
  new URLSearchParams({ ...fields, ...changes });

function onServer(query: URLSearchParams) {
  const card = parseOnServer(query);
  if (card == null) return null;
  const { speed, accuracy, date, standing } = shareLines(card);
  return [speed.toLowerCase(), accuracy, date, standing];
}

function inBrowser(query: URLSearchParams) {
  const card = read.parseShareCard(query);
  if (card == null) return null;
  const { speed, accuracy, standing } = read.shareCardText(card)!;
  return [speed, accuracy, card.date, standing];
}

const cards: readonly (readonly [Record<string, string>, number, number])[] = [
  [{}, 72, 97],
  [{ acc: "0.98" }, 72, 98],
  [{ acc: "1" }, 72, 100],
  [{ acc: "100" }, 72, 100],
  [{ acc: "0" }, 72, 0],
  [{ acc: "97.6" }, 72, 98],
  [{ wpm: "72.5" }, 73, 97],
  [{ wpm: "72.4" }, 72, 97],
  [{ date: "1999-11-02" }, 72, 97],
  [{ date: "2028-02-29" }, 72, 97],
];

for (const [changes, wpm, acc] of cards) {
  const query = link(changes);
  test(`the server and the browser read ${query} alike`, () => {
    const card = [`${wpm} wpm`, `${acc}% accuracy`, query.get("date"), null];
    deepEqual(onServer(query), card);
    deepEqual(inBrowser(query), card);
  });
}

const refused: readonly Record<string, string>[] = [
  { acc: "101" },
  { acc: "-1" },
  { acc: "1e1" },
  { wpm: "401" },
  { wpm: "72.12345" },
  { wpm: "" },
  { date: "2026-02-29" },
  { date: "2026-11-2" },
  { pack: "esv" },
  { book: "hezekiah" },
];

for (const changes of refused) {
  test(`neither takes ${JSON.stringify(changes)}`, () => {
    equal(onServer(link(changes)), null);
    equal(inBrowser(link(changes)), null);
  });
}

test("every whole percent is the same number everywhere", () => {
  for (let acc = 2; acc <= 100; acc++) {
    const query = link({ acc: String(acc) });
    equal(onServer(query)![1], `${acc}% accuracy`);
    equal(inBrowser(query)![1], `${acc}% accuracy`);
  }
});

const attack = `"><script>alert(1)</script><svg onload='x'>&`;

for (const [field, value] of Object.entries(fields)) {
  test(`markup in ${field} makes no card anywhere`, async () => {
    for (const bad of [attack, `${value}${attack}`]) {
      const query = link({ [field]: bad });
      equal(onServer(query), null);
      equal(inBrowser(query), null);
      equal((await get(`/share.png?${query}`)).status, 404);
      const page = await get(`/share?${query}`);
      equal(page.status, 404);
      ok(!(await page.body.text()).includes("alert(1)"));
    }
  });
}

test("markup in a standing or in any other field is left out of the page and the picture", async () => {
  const plain = shareSvg(parseOnServer(link())!);
  const links: readonly Record<string, string>[] = [
    { typed: attack, total: "31086" },
    { typed: "5", total: `31086${attack}` },
    { name: attack, v: attack },
  ];
  for (const changes of links) {
    const query = link(changes);
    equal(shareSvg(parseOnServer(query)!), plain);
    deepEqual(inBrowser(query), inBrowser(link()));
    const page = await get(`/share?${query}`);
    equal(page.status, 200);
    const html = await page.body.text();
    ok(!html.includes("alert(1)") && !html.includes("alert%281%29"));
    const $ = load(html);
    equal($("[data-gt=share] script, [data-gt=share] svg").length, 0);
    match($("[data-gt=share]").text(), /97%/);
  }
});
