/*
 * ISC-18, server side (and ISC-55's server half): `/share` carries an og:image pointing at `/share.png` with the
 * same card fields, and `/share.png` returns a PNG of the card. The URL carries the card itself (pack, book, wpm,
 * acc, date, typed, total, books), so nothing is stored; any other query field (a name, an email) is dropped, never shown.
 * The card's text renders from a font shipped with the server, with system fonts off.
 */
import { deepEqual, equal, match, notDeepEqual, ok } from "node:assert/strict";
import { test } from "node:test";
import { Application } from "@fastr/core";
import { Pack, sharePictureVersion } from "@gutentype/content";
import {
  renderShareImage,
  renderShareSvg,
  shareSvg,
  shippedFontFiles,
} from "@gutentype/server";
import { load } from "cheerio";
import { kMain, startApp, TestContext, viaProxy } from "./server-harness.ts";

const context = new TestContext();

const card = "pack=bsb&book=john&wpm=72&acc=0.98&date=2026-11-02";

async function get(path: string) {
  const request = startApp(context.get(Application, kMain));
  let call = request.GET(path);
  for (const [k, v] of Object.entries(viaProxy)) {
    call = call.header(k, v);
  }
  return await call.send();
}

function pngSize(png: Buffer) {
  equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  equal(png.subarray(12, 16).toString("ascii"), "IHDR");
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}

test("/share names the card and points og:image at /share.png with the same fields", async () => {
  const response = await get(`/share?${card}`);
  equal(response.status, 200);
  const html = await response.body.text();
  const $ = load(html);

  const image = $('meta[property="og:image"]').attr("content")!;
  const url = new URL(image);
  equal(url.origin + url.pathname, "https://gutentype.app/share.png");
  deepEqual(
    Object.fromEntries(url.searchParams),
    Object.fromEntries(new URLSearchParams(`${card}&v=${sharePictureVersion}`)),
  );
  equal($("[data-gt=share] img").attr("src"), image);
  match($('meta[property="og:title"]').attr("content")!, /John/);
  equal($('meta[name="twitter:card"]').attr("content"), "summary_large_image");

  const body = $("[data-gt=share]").text();
  match(body, /John/);
  match(body, /Berean Standard Bible \(BSB\)/);
  match(body, /72 WPM/);
  match(body, /98%/);
  match(body, /2026-11-02/);
  const readouts = $("[data-gt=share] .gt-readout")
    .map((_, el) => `${$(el).find("b").text()}/${$(el).find("small").text()}`)
    .get();
  deepEqual(readouts, [
    "21/Chapters",
    "878/Verses",
    "72/Words a minute",
    "98%/Accuracy",
    "Nov 2/2026",
  ]);
});

test("/share.png returns a 1200 by 630 PNG that can be cached", async () => {
  const response = await get(`/share.png?${card}`);
  equal(response.status, 200);
  equal(response.headers.get("Content-Type"), "image/png");
  match(response.headers.get("Cache-Control")!, /public/);
  const png = await response.body.buffer();
  deepEqual(pngSize(png), { width: 1200, height: 630 });
});

// ISC-109: the card also shows verses typed out of the whole Bible's total; the links above were made before it did.
test("the whole-Bible standing is in the picture and in the links", async () => {
  const query = `${card}&typed=1872&total=31086`;
  const $ = load(await (await get(`/share?${query}`)).body.text());
  for (const [property, more] of [
    ["og:image", `&v=${sharePictureVersion}`],
    ["og:url", ""],
  ]) {
    const url = new URL($(`meta[property="${property}"]`).attr("content")!);
    equal(url.search, `?${query}${more}`);
  }
  // On the card and in the words under it, before any script runs.
  const words = "1,872 of 31,086 verses of the Bible typed";
  equal($("[data-gt=share] .gt-share [data-gt=share-standing]").text(), words);
  ok($("[data-gt=share] .gt-hint").text().includes(words));
  ok($("[data-gt=share] img").attr("alt")!.includes(words));
  const older = load(await (await get(`/share?${card}`)).body.text());
  ok(!older("[data-gt=share]").html()!.includes("of the Bible"));

  const picture = async (q: string) => {
    const response = await get(`/share.png?${q}`);
    equal(response.status, 200);
    return await response.body.buffer();
  };
  const png = await picture(query);
  deepEqual(pngSize(png), { width: 1200, height: 630 });
  const plain = await picture(card);
  notDeepEqual(png, plain);
  notDeepEqual(await picture(`${card}&typed=1873&total=31086`), png);
  // Numbers that are no standing are left out, and the card still draws.
  for (const bad of ["typed=5", "typed=5&total=7", "typed=x&total=31086"]) {
    deepEqual(await picture(`${card}&${bad}`), plain);
  }

  const john = { pack: Pack.BSB, book: Pack.BSB.book("john")!, wpm: 72 };
  const svg = (bible?: { typed: number; total: number }) =>
    shareSvg({ ...john, acc: 0.98, date: "2026-11-02", bible });
  match(
    svg({ typed: 1872, total: 31086 }),
    />1,872 of 31,086 verses of the Bible typed</,
  );
  ok(!svg().includes("of the Bible"));
});

test("the strip of all 66 books is on the page's card and in the picture", async () => {
  // John is the 43rd book: its 878 verses, and 994 of Genesis's 1,533.
  const books = `6${"0".repeat(41)}9${"0".repeat(23)}`;
  const counted = `${card}&typed=1872&total=31086`;
  const query = `${counted}&books=${books}`;
  const page = async (q: string) =>
    load(await (await get(`/share?${q}`)).body.text());
  const $ = await page(query);
  const words = "1 of 66 books · 1,872 of 31,086 verses";
  equal($("[data-gt=share] .gt-share [data-gt=share-standing]").text(), words);
  ok($("[data-gt=share] img").attr("alt")!.includes(words));
  const strip = $("[data-gt=share] .gt-share [data-gt=bible-strip]");
  equal(strip.attr("aria-label"), "1 of 66 books finished, 1 in progress");
  equal(strip.find("[data-here]").attr("data-book"), "john");
  equal(
    new URL($('meta[property="og:image"]').attr("content")!).search,
    `?${query}&v=${sharePictureVersion}`,
  );

  const picture = async (q: string) =>
    await (await get(`/share.png?${q}`)).body.buffer();
  const png = await picture(query);
  deepEqual(pngSize(png), { width: 1200, height: 630 });
  const plain = await picture(counted);
  notDeepEqual(png, plain);
  // Broken, it is left out of the page, the picture and the links.
  const broken = `${counted}&books=${books.slice(1)}`;
  deepEqual(await picture(broken), plain);
  const without = await page(broken);
  equal(without("[data-gt=bible-strip]").length, 0);
  ok(!without.html().includes("books="));
});

// The picture is kept for a year wherever it was seen, so a new drawing needs a new address.
test("/share.png draws the same picture whatever version its address names", async () => {
  const picture = async (query: string) => {
    const response = await get(`/share.png?${query}`);
    equal(response.status, 200);
    return await response.body.buffer();
  };
  const old = await picture(card);
  deepEqual(await picture(`${card}&v=${sharePictureVersion}`), old);
  deepEqual(await picture(`${card}&v=anything`), old);
});

test("the card's text is drawn from the shipped fonts (system fonts off)", async () => {
  const input = {
    pack: "bsb",
    book: "john",
    wpm: 72,
    acc: 0.98,
    date: "2026-11-02",
  };
  const john = await renderShareImage(input);
  const mark = await renderShareImage({ ...input, book: "mark" });
  const faster = await renderShareImage({ ...input, wpm: 99 });
  equal(john.width, 1200);
  equal(john.height, 630);
  notDeepEqual(john.pixels, mark.pixels);
  notDeepEqual(john.pixels, faster.pixels);

  // Proves each of the three shipped faces loaded by family/weight by rendering the exact same SVG
  // with and without each font file in resvg's fontFiles list.
  const svg = shareSvg({
    pack: Pack.BSB,
    book: Pack.BSB.book("john")!,
    wpm: 72,
    acc: 0.98,
    date: "2026-11-02",
  });
  const allFonts = await shippedFontFiles();
  const omit = (suffix: string) => {
    const filtered = allFonts.filter((file) => !file.endsWith(suffix));
    equal(filtered.length, allFonts.length - 1);
    return filtered;
  };
  const withoutHand = await renderShareSvg(svg, {
    fontFiles: omit("ShantellSans-Bold.ttf"),
  });
  const withoutSemiBold = await renderShareSvg(svg, {
    fontFiles: omit("IBMPlexMono-SemiBold.ttf"),
  });
  const withoutMedium = await renderShareSvg(svg, {
    fontFiles: omit("IBMPlexMono-Medium.ttf"),
  });
  notDeepEqual(john.pixels, withoutHand.pixels);
  notDeepEqual(john.pixels, withoutSemiBold.pixels);
  notDeepEqual(john.pixels, withoutMedium.pixels);
});

test("any other query field is dropped from the page and the image link", async () => {
  const extra = `${card}&name=Chuck%20Keith&email=chuck%40example.com&id=42`;
  const html = await (await get(`/share?${extra}`)).body.text();
  ok(
    !/Chuck Keith|chuck%40|example\.com|id=42/.test(html),
    "an identifier reached the page",
  );
  const image = load(html)('meta[property="og:image"]').attr("content")!;
  deepEqual(
    [...new URL(image).searchParams.keys()],
    ["pack", "book", "wpm", "acc", "date", "v"],
  );

  const plain = await (await get(`/share.png?${card}`)).body.buffer();
  const withExtra = await (await get(`/share.png?${extra}`)).body.buffer();
  deepEqual(withExtra, plain);
});

test("accuracy given as a percent reads the same as a fraction", async () => {
  const html = await (
    await get("/share?pack=kjv&book=1-john&wpm=50&acc=91&date=2026-01-31")
  ).body.text();
  const body = load(html)("[data-gt=share]").text();
  match(body, /1 John/);
  match(body, /King James/);
  match(body, /91%/);
});

for (const query of [
  "",
  "pack=esv&book=john&wpm=72&acc=0.98&date=2026-11-02",
  "pack=bsb&book=hezekiah&wpm=72&acc=0.98&date=2026-11-02",
  "pack=bsb&book=john&wpm=-3&acc=0.98&date=2026-11-02",
  "pack=bsb&book=john&wpm=72&acc=1.5x&date=2026-11-02",
  "pack=bsb&book=john&wpm=72&acc=0.98&date=yesterday",
  "pack=bsb&book=john&wpm=72&acc=0.98",
]) {
  test(`a card with bad fields is 404: "${query}"`, async () => {
    equal((await get(`/share?${query}`)).status, 404);
    equal((await get(`/share.png?${query}`)).status, 404);
  });
}

test("the locale variant of /share works too", async () => {
  equal((await get(`/de/share?${card}`)).status, 200);
});

// Review finding (2026-11-02): with a query-free og:url, platforms that key previews by og:url can show one
// person's card for another's link. og:url keeps exactly the card's fields, nothing else.
test("og:url is the card's own URL: the path plus only the card fields", async () => {
  const other = "pack=kjv&book=jude&wpm=40&acc=0.9&date=2026-11-03";
  const extra = `${card}&name=Chuck%20Keith`;
  const urlOf = async (q: string) =>
    new URL(
      load(await (await get(`/share?${q}`)).body.text())(
        'meta[property="og:url"]',
      ).attr("content")!,
    );
  const a = await urlOf(card);
  const b = await urlOf(other);
  const c = await urlOf(extra);
  equal(a.origin + a.pathname, "https://gutentype.app/share");
  notDeepEqual(a.search, b.search);
  deepEqual(
    Object.fromEntries(a.searchParams),
    Object.fromEntries(new URLSearchParams(card)),
  );
  deepEqual(a.search, c.search);
});
