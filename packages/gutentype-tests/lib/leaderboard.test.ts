import { deepEqual, equal, match, ok, throws } from "node:assert/strict";
import { test } from "node:test";
import { Application } from "@fastr/core";
import {
  accountHeader,
  leaderboardPath,
  type LeaderboardResponse,
  namePath,
  scorePath,
  type ScoreResponse,
} from "@gutentype/engine";
import { removeName } from "@gutentype/server/lib/cli/name-remove.ts";
import { Model } from "objection";
import blocklist from "../../gutentype-thirdparties/name-blocklist.json" with { type: "json" };
import { scoreRow, withRankDatabase } from "./rank-fixtures.ts";

// The standalone server test command needs the loader before the app imports styles.
const bundler = "@keybr/test-env-bundler";
await import(bundler);
const { findUser, kMain, startApp, TestContext } =
  await import("./server-harness.ts");
const { nameRemovedTable, nameTable, scoreTable } =
  await import("@gutentype/server");
const { rankFor } = await import("@gutentype/server/lib/rank.ts");

const context = new TestContext();
const app = () => startApp(context.get(Application, kMain));

async function signedIn(id: number) {
  const request = app();
  const user = await findUser(id);
  await request.become(id);
  const account = user.toDetails().id;
  return {
    request,
    score: async () => {
      const response = await request
        .GET(scorePath)
        .header(accountHeader, account)
        .send();
      equal(response.status, 200);
      return response.body.json<ScoreResponse>();
    },
    put: (name: unknown) =>
      request.PUT(namePath).header(accountHeader, account).send({ name }),
    remove: () =>
      request.DELETE(namePath).header(accountHeader, account).send(),
  };
}

type Page = Awaited<ReturnType<typeof signedIn>>;

async function board(page?: Page) {
  const response = await (page?.request ?? app()).GET(leaderboardPath).send();
  equal(response.status, 200);
  equal(response.headers.get("Cache-Control"), "no-store");
  if (!page) equal(response.headers.has("Set-Cookie"), false);
  return response.body.json<LeaderboardResponse>();
}

async function save(page: Page, name: string) {
  const response = await page.put(name);
  equal(response.status, 200);
  equal(response.headers.get("Cache-Control"), "no-store");
  deepEqual(await response.body.json(), { name });
}

async function refused(page: Page, name: unknown, why: RegExp) {
  const response = await page.put(name);
  equal(response.status, 400, JSON.stringify(name));
  equal(response.headers.get("Cache-Control"), "no-store");
  const body = await response.body.json<{ reason: string }>();
  deepEqual(Object.keys(body), ["reason"]);
  match(body.reason, why);
  match(body.reason, /\.$/);
}

const unavailable = /^That name is unavailable\. Choose another name\.$/;

test("ISC-164, ISC-166: only a typed name is stored, changed or cleared, independently of the score", async () => {
  const db = Model.knex();
  const a = await signedIn(1);
  await db(scoreTable).insert(scoreRow(1, 500));
  deepEqual(await db(nameTable), []);
  await save(a, "May");
  await save(a, "MAY");
  await save(a, "Paper Boat_9-BlueSky");
  deepEqual(
    (await db(nameTable)).map((r) => ({ ...r })),
    [
      {
        user_id: 1,
        name: "Paper Boat_9-BlueSky",
        name_lower: "paperboat9bluesky",
      },
    ],
  );
  for (let i = 0; i < 2; i++) {
    const response = await a.remove();
    equal(response.status, 200);
    deepEqual(await response.body.json(), { name: null });
  }
  deepEqual(await db(nameTable), []);
  deepEqual(await db(nameRemovedTable), []);
  deepEqual(await db(scoreTable).pluck("best"), [500]);
});

test("ISC-165: a refusal gives a reason and leaves the previous name alone", async () => {
  const a = await signedIn(1);
  await save(a, "Cassie");
  for (const name of [null, [], 10, {}])
    await refused(a, name, /display name/i);
  for (const name of ["", "   ", "  Jo ", "a".repeat(21)]) {
    await refused(a, name, /3.*20/);
  }
  for (const name of ["a@example.com", "Jo!", "Sun🌞", "One/Two"]) {
    await refused(a, name, /letters/i);
  }
  deepEqual(await Model.knex()(nameTable).pluck("name"), ["Cassie"]);
});

test("ISC-165: reserved names and their folded spellings are unavailable to every account", async () => {
  const a = await signedIn(1);
  const b = await signedIn(2);
  await Model.knex()(scoreTable).insert([scoreRow(1, 500), scoreRow(2, 400)]);
  await refused(a, "NetworkChuck", unavailable);
  for (const name of [
    "networkchuck",
    "NetworkChuck\u3164",
    "N\u0435tworkChuck",
    "Network Chuck",
    "network-chuck",
    "Ｎetwork_Chuck",
    "Chuck",
    "Gutentype",
    "admin",
    "Administrator",
    "Moderator",
    "support",
    "staff",
    "Official",
    "Ａ_d-m in",
    "Oﬃcial",
  ]) {
    await refused(b, name, unavailable);
  }
  deepEqual(await Model.knex()(nameTable), []);
  deepEqual((await board()).top, []);
});

test("ISC-165: fillers, invisible characters and control whitespace never reach the board", async () => {
  const a = await signedIn(1);
  const b = await signedIn(2);
  await Model.knex()(scoreTable).insert([scoreRow(1, 500), scoreRow(2, 400)]);
  await save(a, "River");
  for (const ch of [
    "\u3164",
    "\u115f",
    "\u1160",
    "\uffa0",
    "\u034f",
    "\ufe0f",
    "\u{e0100}",
    "\u0000",
    "\u200b",
    "\u200d",
    "\u00ad",
    "\ufeff",
    "\u0600",
    "\u0378",
    "\ue000",
    "\u{f0000}",
    "\t",
    "\n",
    "\u0085",
  ]) {
    await refused(b, "River" + ch, unavailable);
  }
  for (const name of [
    "\u3164".repeat(3),
    "\u0301".repeat(3),
    "Seed\tPerson\n1",
  ]) {
    await refused(b, name, unavailable);
  }
  await refused(b, "<b>River</b>", /letters/i);
  deepEqual((await board()).top, [{ name: "River", score: 500, place: 1 }]);
});

test("ISC-165: letters must share a script, with digits and plain separators allowed", async () => {
  const a = await signedIn(1);
  for (const name of [
    "\u0405eed Per\u0455on",
    "Ri\u03bder",
    "山River",
    "Аbc",
    "abcЯ",
  ]) {
    await refused(a, name, unavailable);
  }
  for (const name of [
    "Река_3",
    "Δέλτα 7",
    "星-川2",
    "노을빛",
    "カーテン",
    "نهر-٢",
    "777",
  ]) {
    await save(a, name);
  }
  // These scripts are letters only on runtimes with Unicode 18 or later.
  for (const letter of ["\u{18e00}", "\u{3d000}"]) {
    if (/\p{L}/u.test(letter)) {
      await save(a, letter + "23");
      await refused(a, letter + "ab", unavailable);
    }
  }
});

test("ISC-165: names count letters, fold case and ignore padding at the edges", async () => {
  const a = await signedIn(1);
  const b = await signedIn(2);
  const saved = await a.put("  Re\u0301mi  ");
  equal(saved.status, 200);
  deepEqual(await saved.body.json(), { name: "Re\u0301mi" });
  await refused(b, "RÉMI", /taken/i);
  await save(b, "Bible Reader");
});

test("ISC-165: spacing, case and compatibility forms cannot duplicate a listed name", async () => {
  const a = await signedIn(1);
  const b = await signedIn(2);
  const db = Model.knex();
  await db(scoreTable).insert([scoreRow(1, 500), scoreRow(2, 400)]);
  await save(a, "Seed Person 1");
  await save(b, "Seed Person 24");
  for (const variant of [
    "Seed  Person 1",
    "SEED PERSON 1",
    "Ｓｅｅｄ Person １",
    "SeedPerson1",
    "seed-person_1",
    "  seed\u00a0\u2003PERSON\u20291  ",
  ]) {
    await refused(b, variant, /taken/i);
  }
  deepEqual(
    (await board()).top.map((row) => row.name),
    ["Seed Person 1", "Seed Person 24"],
  );
});

test("ISC-165: Unicode whitespace folds before length, storage, display and admin lookup", async () => {
  const a = await signedIn(1);
  const db = Model.knex();
  await db(scoreTable).insert(scoreRow(1, 500));
  const input = "\u2003Ｓeed  \u2009\u00a0Person\u2028\u300024\u205f";
  const response = await a.put(input);
  equal(response.status, 200);
  deepEqual(await response.body.json(), { name: "Ｓeed Person 24" });
  deepEqual(await db(nameTable).pluck("name"), ["Ｓeed Person 24"]);
  deepEqual(await db(nameTable).pluck("name_lower"), ["seedperson24"]);
  equal((await board(a)).you, "Ｓeed Person 24");
  equal(await removeName(db, "  SEED\u2002  person-２４ "), true);
  deepEqual(await db(nameRemovedTable).pluck("name"), ["Ｓeed Person 24"]);
});

for (const name of ["___", "- - -"]) {
  test(`ISC-165: a name needs a letter or digit, refusing "${name}" preserves the listing`, async () => {
    const a = await signedIn(1);
    await Model.knex()(scoreTable).insert(scoreRow(1, 500));
    await save(a, "Reed");
    await refused(a, name, /letter or digit/i);
    equal((await board(a)).you, "Reed");
  });
}

test("ISC-165: a single letter or digit among separators is enough", async () => {
  const a = await signedIn(1);
  for (const name of ["_A_", "-7-", "界--", "_٢_"]) {
    await save(a, name);
  }
});

test("ISC-168: a late name write cannot survive a deleted account", async () => {
  const a = await signedIn(1);
  const db = Model.knex();
  // Simulate the account disappearing after session validation and before the write commits.
  await db.raw(
    "CREATE TRIGGER gone AFTER INSERT ON gutentype_name BEGIN DELETE FROM user WHERE id = NEW.user_id; END",
  );
  try {
    const response = await a.put("Old Page");
    equal(response.status, 403);
    deepEqual(await db(nameTable), []);
  } finally {
    await db.raw("DROP TRIGGER gone");
  }
});

test("ISC-165: the API refuses every blocked word, including case and separator variants", async () => {
  const a = await signedIn(1);
  const words = [...blocklist.words, ...blocklist.fragments];
  ok(words.length > 0);
  equal(new Set(words).size, words.length);
  for (const word of words) {
    await refused(a, word.toUpperCase(), /word/i);
  }
  for (const name of ["Blue-Ass_42", "GreenShitBird", "F-u_C k", "FUCK123"]) {
    await refused(a, name, /word/i);
  }
  deepEqual(await Model.knex()(nameTable), []);
});

test("ISC-165: competing claims have one winner and a rejected rename never changes either owner", async () => {
  const a = await signedIn(1);
  const b = await signedIn(2);
  const replies = await Promise.all([a.put("Sky"), b.put("SKY")]);
  deepEqual(replies.map(({ status }) => status).sort(), [200, 400]);
  for (const response of replies) await response.body.json();
  const [winner, other] = replies[0].status === 200 ? [a, b] : [b, a];
  await save(other, "River");
  await refused(other, "sky", /taken/i);
  const names = () =>
    Model.knex()(nameTable).orderBy("name_lower").pluck("name_lower");
  deepEqual(await names(), ["river", "sky"]);
  await save(winner, "Leaf");
  await save(other, "Sky");
  deepEqual(await names(), ["leaf", "sky"]);
});

test("ISC-165: an admin removal leaves the account unnamed and bars every account from reclaiming the name", async () => {
  const db = Model.knex();
  const a = await signedIn(1);
  const b = await signedIn(2);
  await db(scoreTable).insert([scoreRow(1, 500), scoreRow(2, 400)]);
  await save(a, "Rude Name");
  equal(await removeName(db, "Rude Name"), true);
  deepEqual(await db(nameRemovedTable).pluck("name"), ["Rude Name"]);
  equal((await a.score()).name, null);
  deepEqual(await board(a), { top: [], around: [], you: null });
  await refused(a, "Rude Name", unavailable);
  await refused(b, "Rude Name", unavailable);
  await save(b, "River");
  for (const page of [a, b]) {
    for (const name of [
      "RUDENAME",
      "rude-name",
      "Ｒude_Naｍe",
      "Rude\u2009  name",
    ]) {
      await refused(page, name, unavailable);
    }
  }
  equal((await a.score()).name, null);
  equal((await b.score()).name, "River");
  deepEqual((await board()).top, [{ name: "River", score: 400, place: 2 }]);
  await save(a, "New Leaf");
  equal((await board(a)).you, "New Leaf");
  deepEqual(await db(nameRemovedTable).pluck("name"), ["Rude Name"]);
});

test("ISC-165: earlier removals use Unicode folding while voluntary unlisting frees a name", async () => {
  const db = Model.knex();
  const a = await signedIn(1);
  const b = await signedIn(2);
  await db(nameRemovedTable).insert({ name: "Étoile Bleue", removed_at: 1 });
  await refused(a, "E\u0301TOILE_bleue", unavailable);
  await save(a, "Paper Boat");
  equal((await a.remove()).status, 200);
  await save(b, "paper-boat");
  deepEqual(await db(nameRemovedTable).pluck("name"), ["Étoile Bleue"]);
});

test("ISC-165: name-remove records the original spelling and time alone, once per removal", async () => {
  await withRankDatabase("name-remove", (db, run) => {
    db.exec(
      "INSERT INTO gutentype_name VALUES (1, 'Paper Boat', 'paperboat'), (2, 'Reed', 'reed')",
    );
    const start = Date.now();
    match(run("PAPER-BOAT"), /removed/i);
    throws(() => run("Paper Boat"));
    const [remaining] = db.prepare("SELECT name FROM gutentype_name").all();
    equal(remaining.name, "Reed");
    const removals = db.prepare("SELECT * FROM gutentype_name_removed").all();
    equal(removals.length, 1);
    const [{ name, removed_at, ...extra }] = removals;
    equal(name, "Paper Boat");
    ok(Number(removed_at) >= start && Number(removed_at) <= Date.now());
    deepEqual(extra, {});
    // A failed audit write must leave the listing in place.
    db.exec(
      "CREATE TRIGGER refuse BEFORE INSERT ON gutentype_name_removed BEGIN SELECT RAISE(ABORT, 'fixture'); END",
    );
    throws(() => run("Reed"));
    equal(db.prepare("SELECT name FROM gutentype_name").get()?.name, "Reed");
  });
});

test("ISC-164, ISC-165, ISC-166: an unnamed best moves places but only deliberate listings are public", async () => {
  const db = Model.knex();
  const a = await signedIn(1);
  const b = await signedIn(2);
  await db(scoreTable).insert([
    scoreRow(1, 700),
    { ...scoreRow(2, 600), score: 100 },
  ]);
  await save(b, "Sail");
  const sail = { name: "Sail", score: 600, place: 2 };
  const single = { top: [sail], around: [], you: null };
  deepEqual(await board(), single);
  deepEqual(await board(a), single);
  deepEqual(await board(b), { ...single, around: [sail], you: "Sail" });
  await save(a, "Maple");
  const maple = { name: "Maple", score: 700, place: 1 };
  const top = [maple, sail];
  deepEqual(await board(), { top, around: [], you: null });
  deepEqual(await board(a), { top, around: top, you: "Maple" });
  equal(await removeName(db, "maple"), true);
  deepEqual(await board(a), single);
  deepEqual(await rankFor(1), { place: 1, ranked: 2 });
  await save(a, "Oak");
  equal((await board(a)).you, "Oak");
  await (await a.remove()).body.json();
  deepEqual(await board(), single);
});

test("ISC-162, ISC-164: tied bests share a place, named neighbours are stable and unranked names stay private", async () => {
  const db = Model.knex();
  const a = await signedIn(1);
  const b = await signedIn(2);
  const c = await signedIn(3);
  await db(scoreTable).insert([
    scoreRow(1, 400),
    scoreRow(2, 400),
    scoreRow(3, 0),
  ]);
  await save(a, "Zinc");
  await save(b, "amber");
  await save(c, "Rose");
  const top = [
    { name: "amber", score: 400, place: 1 },
    { name: "Zinc", score: 400, place: 1 },
    { name: "Rose", score: 0, place: 3 },
  ];
  deepEqual(await board(a), { top, around: top, you: "Zinc" });
  deepEqual((await board(b)).around, top.slice(0, 2));
  deepEqual((await board(c)).around, top.slice(1));
  await db(scoreTable).where({ user_id: 2 }).update({ dropped: true });
  await db(scoreTable)
    .where({ user_id: 3 })
    .update({ score: null, best: null });
  const remaining = { top: [top[1]], around: [], you: null };
  deepEqual(await board(b), remaining);
  deepEqual(await board(c), remaining);
});

test("ISC-164, ISC-166: 100 named rows, plus just the viewer and adjacent listings far below the cutoff", async () => {
  const db = Model.knex();
  const viewer = await signedIn(1);
  await db(scoreTable).insert([
    scoreRow(1, 50),
    scoreRow(2, 1000),
    scoreRow(3, 51),
    scoreRow(4, 40),
    ...Array.from({ length: 110 }, (_, i) => scoreRow(i + 5, 900 - i)),
  ]);
  // The best (1000) and the closest score above the viewer (51) are both unnamed.
  const listing = (user_id: number, name: string) => ({
    user_id,
    name,
    name_lower: name.toLowerCase().replaceAll(" ", ""),
  });
  await db(nameTable).insert([
    listing(4, "Last"),
    ...Array.from({ length: 110 }, (_, i) => listing(i + 5, `Reader ${i}`)),
  ]);
  await save(viewer, "Near End");
  const top = Array.from({ length: 100 }, (_, i) => ({
    name: `Reader ${i}`,
    score: 900 - i,
    place: i + 2,
  }));
  deepEqual(await board(), { top, around: [], you: null });
  deepEqual(await board(viewer), {
    top,
    around: [
      { name: "Reader 109", score: 791, place: 111 },
      { name: "Near End", score: 50, place: 113 },
      { name: "Last", score: 40, place: 114 },
    ],
    you: "Near End",
  });
});
