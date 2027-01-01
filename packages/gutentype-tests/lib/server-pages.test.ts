/*
 * The server-rendered pages behind ISC-13 (`/read` lists every book with chapters done out of total, John first),
 * ISC-28 (`/translations` shows each pack's license and source URL), ISC-41 (`/privacy` says what is stored and for
 * how long), ISC-62 (no "surplus" sentence on `/donate` yet) and ISC-66 (every page names the active translation).
 * A curl, a crawler and the first paint all see this content before the browser app mounts.
 */
import { deepEqual, equal, match, ok } from "node:assert/strict";
import { test } from "node:test";
import { Application } from "@fastr/core";
import { type ScoreView, type TypedVerse } from "@gutentype/challenge";
import {
  accountHeader,
  donateCopy,
  Pack,
  privacyCopy,
  translationLabel,
} from "@gutentype/content";
import { load } from "cheerio";
import {
  findUser,
  kMain,
  startApp,
  TestContext,
  viaProxy,
} from "./server-harness.ts";

const {
  BibleCounter,
  BibleShelf,
  ContinueLink,
  countBible,
  findNextVerse,
  ScoreReadout,
  TodaySide,
  YearCard,
} = await import("@gutentype/challenge");
const { readServed } = await import("@gutentype/challenge/lib/served.ts");
const { createElement } = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
const { MemoryRouter } = await import("react-router");

const context = new TestContext();

async function page(path: string, as: string | null = null) {
  const request = startApp(context.get(Application, kMain));
  if (as != null) {
    await request.become((await findUser(as)).id!);
  }
  let call = request.GET(path);
  for (const [k, v] of Object.entries(viaProxy)) {
    call = call.header(k, v);
  }
  const response = await call.send();
  return {
    request,
    status: response.status,
    type: response.headers.get("Content-Type"),
    $: load(await response.body.text()),
  };
}

/** Sends rows as the page of the person who is signed in does. */
async function putRows(
  request: ReturnType<typeof startApp>,
  email: string,
  rows: readonly unknown[],
) {
  const { id } = (await findUser(email)).toDetails();
  const response = await request
    .PUT("/_/gutentype/read")
    .header(accountHeader, id)
    .send({ rows });
  equal(response.status, 204);
}

const gutentypePages = [
  "/",
  "/learn",
  "/learn/score",
  "/learn/drill",
  "/read",
  "/read/john",
  "/read/john/1",
  "/translations",
  "/privacy",
  "/donate",
  "/account",
];

for (const path of gutentypePages) {
  test(`${path} renders Keybr's shell with a real body and the translation label`, async () => {
    const { status, type, $ } = await page(path);
    equal(status, 200);
    equal(type, "text/html; charset=UTF-8");
    equal($("script#page-data").length, 1);
    equal($("#root").length, 1);
    ok($("[data-gt=page]").length === 1, "no server-rendered body");
    match($("body").text(), /Berean Standard Bible \(BSB\)/);
    equal($('meta[name="version"]').length, 1);
  });

  test(`${path} also answers under a locale`, async () => {
    equal((await page(`/de${path === "/" ? "" : path}`)).status, 200);
  });
}

test("the front page's band, title, description and card state the challenge and its size", async () => {
  const { $ } = await page("/");
  equal($("h1").length, 1);
  equal($("h1, h2, h3").first().text(), "Type the whole Bible");
  const band = $("[data-gt=page] .gt-band").text();
  match(band, /31,086 verses to type, any book in any order/);
  match(band, /Berean Standard Bible \(BSB\)/);
  const title = "Type the whole Bible \u00B7 Gutentype";
  equal($("title").text(), title);
  equal($('meta[property="og:title"]').attr("content"), title);
  const line =
    "Type the whole Bible: 31,086 verses in the Berean Standard Bible (BSB), any book in any order.";
  for (const meta of ['[name="description"]', '[property="og:description"]']) {
    equal($("meta" + meta).length, 1);
    equal($("meta" + meta).attr("content"), line);
  }
  match(
    $('meta[property="og:image"]').attr("content") ?? "",
    /^https?:\/\/[^/]+\/assets\/[0-9a-f]{16}\.png$/,
  );
  // Every book is a link, and none is said to come first.
  deepEqual(
    $("[data-gt=bible-shelf] a")
      .map((_, a) => $(a).attr("href"))
      .get(),
    Pack.BSB.info.books.map(({ id }) => "/read/" + id),
  );
});

/** What the browser app draws for these verses. `pending` is its first moment, before it has read any. */
function appParts(
  rows: readonly TypedVerse[],
  pending = false,
  scoreView: ScoreView = { state: "pending" },
) {
  const view = {
    count: countBible(rows, Pack.BSB),
    next: findNextVerse(rows, Pack.BSB),
    pending,
  };
  const $ = load(
    renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(BibleCounter, { view }),
        createElement(ScoreReadout, { view: scoreView }),
        createElement(ContinueLink, { view }),
        createElement(TodaySide),
        createElement(YearCard, { view, start: "" }),
        createElement(BibleShelf, { view }),
      ),
    ),
  );
  $("a").removeAttr("data-discover"); // The router's own mark on its links.
  return $;
}

test("signed out, the front page waits as the app does, and claims nothing of the person", async () => {
  const { $ } = await page("/");
  const app = appParts([], true);
  equal($.html("[data-gt=bible-shelf]"), app.html("[data-gt=bible-shelf]"));
  // Whether someone has joined Bible in a Year is the browser's to tell too.
  equal($("[data-gt=year-card]").hasClass("gt-year--held"), true);
  equal($("[data-gt=year-card]").html(), app("[data-gt=year-card]").html());
  equal($.html(".gt-front .gt-bible__parts"), app.html(".gt-bible__parts"));
  equal($(".gt-front .gt-go").text(), app(".gt-go").text());
  equal($(".gt-front .gt-go").attr("class"), app(".gt-go").attr("class"));
  equal($(".gt-front > [data-gt=score]").length, 1);
  equal($.html(".gt-front [data-gt=score]"), app.html("[data-gt=score]"));
  equal($(".gt-front__go .gt-side").length, 1);
  equal($.html(".gt-front .gt-side"), app.html(".gt-side"));
  // The default translation's size is not theirs to be told: it is held back wherever the app will run.
  equal($(".gt-front--held").length, 1);
  equal($("[data-gt-progress]").length, 0);
});

test("signed in, the front page counts the verses of every translation and says where to go on", async () => {
  const request = startApp(context.get(Application, kMain));
  await request.become((await findUser("user3@keybr.com")).id!);
  const row = { speed: 200, accuracy: 1 };
  const rows = [
    { ...row, pack: "bsb", book: "genesis", chapter: 1, verse: 1, ts: 1 },
    { ...row, pack: "kjv", book: "ruth", chapter: 1, verse: 1, ts: 2 },
    { ...row, pack: "bsb", book: "ruth", chapter: 1, verse: 1, ts: 3 },
  ];
  await putRows(request, "user3@keybr.com", rows);
  const { $ } = await page("/", "user3@keybr.com");
  match($(".gt-band").text(), /2\s*of 31,086 verses typed/);
  const go = $(".gt-band a");
  equal(go.text(), "Continue at Ruth 1:2");
  equal(go.attr("href"), "/read/ruth/1?verse=2");
  const app = appParts(rows);
  equal($.html("[data-gt=bible-shelf]"), app.html("[data-gt=bible-shelf]"));
  equal($.html("[data-gt=year-card]"), app.html("[data-gt=year-card]"));
  equal($(".gt-front .gt-bible--lead").html(), app(".gt-bible--lead").html());
  equal($(".gt-front > [data-gt=score]").length, 1);
  equal($.html(".gt-front [data-gt=score]"), app.html("[data-gt=score]"));
  equal(go.text(), app(".gt-go").text());
  equal($.html(".gt-front .gt-side"), app.html(".gt-side"));
  equal($(".gt-front--held").length, 0, "nothing waits: the account knows");
  equal($(".gt-go--pending, [data-state=wait]").length, 0);
  equal($(".gt-wait").not("[data-gt=score] .gt-wait").length, 0);

  // The app is handed the same numbers, for until it has read the account itself.
  const count = countBible(rows, Pack.BSB);
  const next = findNextVerse(rows, Pack.BSB);
  for (const path of ["/", "/read", "/read/ruth"]) {
    const served = (await page(path, "user3@keybr.com"))
      .$("main")
      .attr("data-gt-progress")!;
    deepEqual(readServed(served, Pack.BSB), { count, next });
    equal(readServed(served, Pack.KJV), null);
  }
});

test("the server's links to a verse and to a book stay in the page's language", async () => {
  for (const [locale, base] of [
    ["", ""],
    ["/de", "/de"],
    ["/pt-br", "/pt-br"],
  ]) {
    const user = "user2@keybr.com"; // Signed in, the front page's button names a verse.
    for (const [path, button, books] of [
      [locale || "/", ".gt-front .gt-go", "[data-gt=bible-shelf] a"],
      [`${locale}/read`, "[data-gt=keep] a", "[data-gt=books] a"],
    ]) {
      const { $ } = await page(path, user);
      equal($(button).attr("href"), `${base}/read/john/1?verse=1`, path);
      deepEqual(
        $(books)
          .map((_, a) => $(a).attr("href"))
          .get(),
        Pack.BSB.info.books.map(({ id }) => `${base}/read/${id}`),
        path,
      );
    }
    for (const user of [undefined, "user2@keybr.com"]) {
      const links = async (path: string, selector: string) => {
        const { $ } = await page(`${base}${path}`, user);
        return $(selector)
          .map((_, a) => $(a).attr("href"))
          .get();
      };
      deepEqual(await links("/read/ruth", ".gt-crumbs a, .gt-chap"), [
        `${base}/read`,
        ...[1, 2, 3, 4].map((chapter) => `${base}/read/ruth/${chapter}`),
      ]);
      deepEqual(await links("/read/ruth/2", ".gt-crumbs a"), [
        `${base}/read`,
        `${base}/read/ruth`,
      ]);
    }
  }
  // Signed out too, where the pages wait.
  const { $ } = await page("/de/read");
  equal($("[data-gt=keep] a").attr("href"), "/de/read");
  equal($("[data-gt=books] a").first().attr("href"), "/de/read/genesis");
  const front = await page("/de");
  equal(front.$(".gt-front .gt-go").attr("href"), "/de/read");
  equal(
    front.$("[data-gt=bible-shelf] a").first().attr("href"),
    "/de/read/genesis",
  );
});

test("ISC-195: the score page says the score's rule, true for a person with fewer than 100 verses too", async () => {
  const { $ } = await page("/learn/score");
  equal(
    $("p.gt-lead").text(),
    "Your score is the average speed of your latest 100 verses typed on a keyboard, cut down for missed keys; once you have 100, each new one pushes out the oldest one.",
  );
});

test("Bible in a Year says what it is, and that no streak depends on it", async () => {
  const { $ } = await page("/year");
  equal($("h1").text(), "Bible in a Year");
  match($("main").text(), /365 days.*The day you join is Day 1/);
  match($("main").text(), /Your streak does not depend on it/);
});

test("ISC-217: the account keeps the start of Bible in a Year, and another browser is handed it", async () => {
  const request = startApp(context.get(Application, kMain));
  await request.become((await findUser("user1@keybr.com")).id!);
  const card = async () =>
    (await page("/", "user1@keybr.com")).$("[data-gt=year-card]");
  equal((await card()).attr("data-joined"), "no");
  const response = await request
    .PUT("/_/sync/settings")
    .send({ "gutentype.year": "2027-01-01" });
  equal(response.status, 204);
  const joined = await card();
  equal(joined.attr("data-joined"), "yes");
  ok(joined.hasClass("gt-year--held"));
  match(
    (await page("/year", "user1@keybr.com")).$.html(),
    /"gutentype\.year":"2027-01-01"/,
  );
});

test("Learn has an address of its own, and says what it is", async () => {
  const { $ } = await page("/learn");
  equal($("title").text(), "Learn \u00B7 Gutentype");
  match($("[data-gt=intro]").text(), /^Learn to touch-type\./);
});

test("/read lists Old and New Testament shelves in Bible order, with John first through the top card", async () => {
  // An account with nothing typed: the server knows that, as it cannot of a person who is signed out.
  const { $ } = await page("/read", "user2@keybr.com");
  const keep = $("[data-gt=keep]");
  equal(keep.length, 1);
  match(keep.text(), /John/);
  match(keep.text(), /0 of 21 chapters done/);
  equal(keep.find("a").attr("href"), "/read/john/1?verse=1");

  const shelves = $("[data-gt=books]");
  equal(shelves.length, 2);
  equal(shelves.eq(0).find("[data-gt=book]").length, 39);
  equal(shelves.eq(1).find("[data-gt=book]").length, 27);

  const books = $("[data-gt=books] [data-gt=book]");
  equal(books.length, 66);
  equal(books.first().attr("data-book"), "genesis");
  equal(books.first().attr("data-gt-book"), "genesis");
  match(books.first().text(), /Genesis/);
  match(books.first().text(), /0 of 50/);
  equal(books.first().find("a").attr("href"), "/read/genesis");
  equal(new Set(books.map((_, b) => $(b).attr("data-book")).get()).size, 66);
  const john = books.filter((_, b) => $(b).attr("data-book") === "john");
  match(john.text(), /John/);
  match(john.text(), /0 of 21/);
});

// The browser holds a signed-out person's verses, and their translation: until the script runs the page only waits.
for (const path of ["/read", "/read/john"]) {
  test(`signed out, ${path} waits and claims no number, no mark and no next verse`, async () => {
    const { $ } = await page(path);
    const tiles = $("[data-gt=book], [data-gt=chapter]");
    equal(tiles.length, path === "/read" ? 66 : 21);
    equal(tiles.find("[data-state=wait]").length, tiles.length);
    equal(tiles.find("[data-sym], [data-gt-mark]").length, 0);
    equal(tiles.filter("[data-done]").length, 0);
    ok(!/\d of |\d verses|Start at|Continue at/.test($("main").text()));
    if (path === "/read") {
      equal($("[data-gt=bible-strip] [data-state=wait]").length, 66);
      equal($(".gt-bible").text().trim(), "Counting verses");
      equal($("[data-gt-testament=old] .gt-label").text(), "Counting verses");
      equal($("[data-gt=keep] a").text(), "All books");
    }
  });
}

test("signed in, /read and /read/:book reflect done and partial progress in the person's pack", async () => {
  const request = startApp(context.get(Application, kMain));
  const user = await findUser("user1@keybr.com");
  await request.become(user.id!);
  await request.PUT("/_/sync/settings").send({ "gutentype.pack": "kjv" });
  const verses = Pack.KJV.book("jude")!.chapters[0];
  const rows = [
    ...Array.from({ length: verses }, (_, i) => ({
      pack: "kjv",
      book: "jude",
      chapter: 1,
      verse: i + 1,
      speed: 200,
      accuracy: 1,
      ts: 1,
    })),
    {
      pack: "kjv",
      book: "john",
      chapter: 1,
      verse: 1,
      speed: 220,
      accuracy: 0.98,
      ts: 2,
    },
  ];
  await putRows(request, "user1@keybr.com", rows);

  const { $ } = await page("/read", "user1@keybr.com");
  match($("body").text(), /King James Version \(KJV\)/);
  const jude = $("[data-gt=books] [data-gt=book][data-book=jude]");
  equal(jude.attr("data-done"), "true");
  equal(jude.find('[data-gt-mark="done"] [data-sym="tick"]').length, 1);

  const john = $("[data-gt=books] [data-gt=book][data-book=john]");
  equal(john.find("a").attr("data-state"), "work");
  equal(john.find('[data-gt-mark="partial"] [data-sym="half"]').length, 1);
  const small = (id: string) =>
    $(`[data-gt=books] [data-gt=book][data-book=${id}] small`).text();
  equal(
    small("john"),
    "0 of 21 chapters done, in progress1 of 879 verses typed",
  );
  equal(small("jude"), "1 of 1 chapter done25 of 25 verses typed");
  equal(small("genesis"), "0 of 50 chapters done0 of 1,533 verses typed");

  // The whole-Bible counter and its parts, and Continue in the chapter typed last (ISC-99, ISC-102, ISC-108).
  match($(".gt-bible").text(), /^26 of 31,102 verses typed/);
  match($(".gt-bible").text(), /1 of 66 books · 1 of 1,189 chapters$/);
  equal(
    $(".gt-tally [data-gt=bible-strip]").attr("aria-label"),
    "1 of 66 books finished, 1 in progress",
  );
  equal(
    $("[data-gt-testament=new] .gt-label").text(),
    "27 books · 26 of 7,957 verses typed",
  );
  equal($("[data-gt=keep] a").text(), "Continue at John 1:2");
  equal($("[data-gt=keep] a").attr("href"), "/read/john/1?verse=2");

  const johnPage = await page("/read/john", "user1@keybr.com");
  const ch1 = johnPage.$('[data-gt=chapter][data-chapter="1"]');
  equal(ch1.find("a").attr("data-state"), "work");
  equal(ch1.find('[data-gt-mark="partial"] [data-sym="half"]').length, 1);
  match(ch1.text(), /1 of 51 verses/);
});

test("signed in, the top card of /read offers a book with verses left, and says when there is none", async () => {
  const request = startApp(context.get(Application, kMain));
  const user = await findUser("user2@keybr.com");
  await request.become(user.id!);
  const finish = async (ids: readonly string[], ts: number) => {
    const rows = ids.flatMap((id) =>
      Pack.BSB.book(id)!.chapters.flatMap((count, c) =>
        Array.from({ length: count }, (_, v) => ({
          pack: "bsb",
          book: id,
          chapter: c + 1,
          verse: v + 1,
          speed: 200,
          accuracy: 1,
          ts,
        })),
      ),
    );
    await putRows(request, "user2@keybr.com", rows);
    return (await page("/read", "user2@keybr.com")).$("[data-gt=keep]");
  };

  const next = await finish(["john"], 1);
  equal(next.find(".gt-label").text(), "Next book");
  equal(next.find("h2").text(), "Acts");
  match(next.text(), /0 of 28 chapters done/);
  equal(next.find("a").text(), "Continue at Acts 1:1");
  equal(next.find("a").attr("href"), "/read/acts/1?verse=1");

  const done = await finish(
    Pack.BSB.info.books.map(({ id }) => id),
    2,
  );
  equal(done.find(".gt-label").text(), "Finished");
  equal(done.find("h2").text(), "Every book");
  match(done.text(), /66 of 66 books done/);
  equal(done.find("a").length, 0);
});

test("signed in, /read counts a verse typed in both translations once", async () => {
  const request = startApp(context.get(Application, kMain));
  const user = await findUser("user3@keybr.com");
  await request.become(user.id!);
  const row = { book: "john", chapter: 5, speed: 200, accuracy: 1 };
  const rows = [
    { ...row, pack: "bsb", verse: 1, ts: 1 },
    { ...row, pack: "kjv", verse: 1, ts: 2 },
    { ...row, pack: "kjv", verse: 2, ts: 3 },
  ];
  await putRows(request, "user3@keybr.com", rows);
  const { $ } = await page("/read", "user3@keybr.com");
  match($(".gt-bible").text(), /^2 of 31,086 verses typed/);
  equal($("[data-gt=keep] a").text(), "Continue at John 5:3");

  // Its book page too: the chapter has both verses, whichever translation they were typed in.
  const book = await page("/read/john", "user3@keybr.com");
  match(book.$('[data-gt=chapter][data-chapter="5"]').text(), /2 of 46 verses/);
});

test("a book page lists its chapters; a chapter page shows numbered verses", async () => {
  const book = await page("/read/john");
  equal(book.$("[data-gt=chapter]").length, 21);
  equal(book.$("[data-gt=chapter] a").first().attr("href"), "/read/john/1");

  const chapter = await page("/read/john/3");
  const verses = chapter.$("[data-gt=verse]");
  equal(verses.length, 36);
  const sixteen = verses.filter(
    (_, v) => chapter.$(v).attr("data-verse") === "16",
  );
  match(sixteen.text(), /^16/);
  match(sixteen.text(), /For God so loved the world/);
});

test("a chapter page skips the verses the pack omits", async () => {
  const { $ } = await page("/read/john/5");
  const numbers = $("[data-gt=verse]")
    .map((_, v) => $(v).attr("data-verse"))
    .get();
  ok(!numbers.includes("4"), "omitted verse 5:4 shown");
  ok(numbers.includes("3") && numbers.includes("5"));
});

for (const path of [
  "/read/hezekiah",
  "/read/john/22",
  "/read/john/0",
  "/read/john/x",
]) {
  test(`${path} is 404`, async () => {
    equal((await page(path)).status, 404);
  });
}

test("/translations shows every pack's license text and source URL", async () => {
  const { $ } = await page("/translations");
  const packs = $("[data-gt=packs] [data-gt=pack]");
  equal(packs.length, Pack.ALL.size);
  for (const pack of Pack.ALL) {
    const item = packs.filter((_, p) => $(p).attr("data-pack") === pack.id);
    match(
      item.text(),
      new RegExp(translationLabel(pack).replace(/[()]/g, "\\$&")),
    );
    ok(item.text().includes(pack.info.license), `${pack.id} license missing`);
    equal(item.find(`a[href="${pack.info.sourceUrl}"]`).length, 1);
  }
});

test("/privacy says what is stored and for how long", async () => {
  const { $ } = await page("/privacy");
  const text = $("[data-gt=page]").text();
  for (const section of privacyCopy.sections) {
    ok(text.includes(section.heading));
    for (const p of section.paragraphs) {
      ok(text.includes(p), `missing: ${p}`);
    }
  }
  match(text, /email/);
  match(text, /anonymous count/);
  match(text, /14 days/);
  match(text, /15 minutes/);
  match(
    text,
    /the time of each valid request and a salted SHA-256 hash of your network for at least one hour\./,
  );
  match(
    text,
    /Once the record is more than an hour old, we delete it the next time anyone asks for a sign-in email, even if we refuse that request\./,
  );
});

test("ISC-128: /privacy names the mail service, what it is given and the log it keeps", async () => {
  const text = (await page("/privacy")).$("[data-gt=page]").text();
  match(text, /Sign-in emails are carried by Cloudflare/);
  match(text, /We give it your email address and the sign-in link/);
  match(text, /keeps a delivery log that holds your address/);
  match(text, /mail key lives only in the server's env file/);
  ok(!/mailgun/i.test(text));
});

test("ISC-126: /privacy says what opening a sign-in link stores, and for how long", async () => {
  const text = (await page("/privacy")).$("[data-gt=page]").text();
  match(
    text,
    /If you are signed in, opening a valid sign-in link leaves your session unchanged and starts no new one\./,
  );
  match(
    text,
    /Each time you open a valid sign-in link while signed out, your browser gets a fresh session cookie\./,
  );
  match(
    text,
    /The first five times anyone does this with the same link, the server saves an empty session file\./,
  );
  match(
    text,
    /From the sixth time on, it saves a file only when you press the button and sign in\./,
  );
  ok(!text.includes("One link starts at most five sessions"));
  match(text, /stops working after 14 days.* by a daily clean-up/);
});

test("ISC-130:/privacy says where a Google picture loads from and when unused links go", async () => {
  const text = (await page("/privacy")).$("[data-gt=page]").text();
  match(text, /your Google profile picture .* loads from Google/);
  match(
    text,
    /Before we try to send a sign-in email, we store your email address, the link code and the time we created the link\./,
  );
  match(
    text,
    /The link stops working after 15 minutes\. We delete the record when you use the link\. A new link for the same address replaces the old one\./,
  );
  match(
    text,
    /Once an unused link is more than 15 minutes old, we delete its record the next time anyone asks for a sign-in email, even if we refuse that request\./,
  );
  ok(!/deleted after 15 minutes/.test(text));
});

test("/donate carries the page copy and no surplus sentence", async () => {
  const { $ } = await page("/donate");
  const text = $("[data-gt=page]").text();
  for (const p of donateCopy.paragraphs) {
    ok(text.includes(p));
  }
  ok(!/surplus/i.test($("body").text()));
});

test("Gutentype pages carry their own titles and metas, never keybr.com", async () => {
  for (const path of gutentypePages) {
    const { $ } = await page(path);
    ok(
      !/keybr/i.test($("head").html() ?? ""),
      `${path} names keybr in its head`,
    );
    match($("title").text(), /Gutentype/);
  }
});
