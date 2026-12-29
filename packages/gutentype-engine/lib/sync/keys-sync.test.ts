/*
 * ISC-167 and ISC-163 in the browser: nothing about typing is sent signed out or before the sentence that names
 * keystrokes is accepted; after it, a second browser holds the same record. The account is a stand-in that speaks the
 * contract of `wire.ts` over `fetch`.
 */
import { deepEqual, equal, ok } from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import { type CompactVerse, expandVerse } from "../record.ts";
import { makeTypist } from "../typist.ts";
import {
  accountHeader,
  keysBatchBytes,
  keysBatchSize,
  type KeysPut,
} from "../wire.ts";
import {
  agreeToKeys,
  browserKeysAgreement,
  eraseKeys,
  keysAgreement,
  openKeys,
  settleKeys,
  syncKeys,
} from "./index.ts";
import { MemoryKeysStore as MemoryStore } from "./memory-store.test-helper.ts";
import { batches } from "./remote.ts";

mock.timers.enable({ apis: ["Date"], now: Date.parse("2027-03-01T12:00:00Z") });

const typist = makeTypist({ seed: 167 });
const start = Date.now() - 1_000_000;
const verse = (n: number, pack = "bsb") =>
  typist.verse(
    { pack, book: "john", chapter: 1, verse: n },
    "A made-up line.",
    start + n * 10_000,
  );
const nothing = { unsent: 0, clock: 0, overlap: 0, text: 0, full: 0 };
const me = { id: "person", email: "person@example.com" };

class Marks {
  readonly items = new Map<string, string>();
  getItem = (key: string) => this.items.get(key) ?? null;
  setItem = (key: string, value: string) => void this.items.set(key, value);
  removeItem = (key: string) => void this.items.delete(key);
}

/** The account, page by page, and every request it was asked. */
class Server {
  session: string | null = me.id;
  down = false;
  rows: CompactVerse[] = [];
  asked: string[] = [];
  readonly put: KeysPut[] = [];
  /** What it answers to an upload in place of taking it. */
  status: number | null = null;
  /** The body of its 200, in place of taking the upload. */
  answer: unknown;
  fetch = async (input: unknown, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(String(input), "https://example.com");
    this.asked.push(`${init.method} ${url.pathname}${url.search}`);
    if (this.down) throw new TypeError("Failed to fetch");
    const named = new Headers(init.headers).get(accountHeader);
    if (this.session == null) return new Response("{}", { status: 403 });
    if (named !== this.session) return new Response("{}", { status: 409 });
    if (init.method === "PUT") {
      if (this.status != null) {
        return new Response("{}", { status: this.status });
      }
      const batch = JSON.parse(String(init.body)) as KeysPut;
      this.put.push(batch);
      if (this.answer !== undefined) return Response.json(this.answer);
      for (const row of batch.rows) {
        if (!this.rows.some((have) => have.finishedAt === row.finishedAt)) {
          this.rows.push(row);
        }
      }
      return new Response(null, { status: 204 });
    }
    const after = url.searchParams.get("after");
    if (after === "unknown") return new Response("{}", { status: 400 });
    const rows = this.rows
      .filter((row) => row.pack === url.searchParams.get("pack"))
      .filter((row) => row.finishedAt > Number(after ?? 0))
      .sort((a, b) => a.finishedAt - b.finishedAt)
      .slice(0, 2);
    return Response.json({
      rows,
      next: rows.length > 0 ? String(rows.at(-1)!.finishedAt) : null,
    });
  };
  puts = () => this.asked.filter((line) => line.startsWith("PUT"));
}

let server: Server;
let local: Marks;

/** Another browser: no mark and no memory of the first. */
function newBrowser(): MemoryStore {
  keysAgreement.forget(me.id);
  local = new Marks();
  for (const [name, value] of [
    ["localStorage", local],
    ["sessionStorage", new Marks()],
  ] as const) {
    Object.defineProperty(globalThis, name, { value, configurable: true });
  }
  return new MemoryStore();
}

const finishes = (store: MemoryStore) =>
  store.getSnapshot().records.toSorted((a, b) => a.finishedAt - b.finishedAt);

beforeEach(() => {
  server = new Server();
  mock.method(globalThis, "fetch", server.fetch);
});

test("signed out, opening the record and finishing verses ask the server for nothing", async () => {
  const store = newBrowser();
  store.record(verse(1));
  equal(await openKeys(null, store), "signed-out");
  store.record(verse(2));
  equal(await syncKeys(null, store), "signed-out");
  deepEqual(server.asked, []);
});

test("an account that agreed to the older sentence sends no keystroke until it accepts the new one", async () => {
  const store = newBrowser();
  local.setItem("gutentype.days-agreed.person", "1"); // The older sentence.
  local.setItem("gutentype.days-agreed", `${Date.now()} google`);
  store.record(verse(1));
  store.record(verse(2, "kjv"));
  equal(await openKeys({ ...me, google: true }, store), "consent-required");
  store.record(verse(3));
  equal(await syncKeys(me.id, store), "consent-required");
  deepEqual(server.puts(), []);
  equal(finishes(store).length, 3);
  deepEqual(await store.unsent(me.id), [store.rows[2].verse], "two are held");

  equal(await agreeToKeys(me.id, store), "synced");
  deepEqual(
    server.put.map(({ pack, rows }) => [pack, rows.length]),
    [
      ["bsb", 2],
      ["kjv", 1],
    ],
  );
  deepEqual(await store.unsent(me.id), []);
  equal(await syncKeys(me.id, store), "synced");
  equal(server.puts().length, 2, "a stored verse is not sent again");
});

test("an account that has not agreed is asked about once a page, not after every verse", async () => {
  const store = newBrowser();
  equal(await openKeys(me, store), "consent-required");
  const { length } = server.asked;
  equal(await syncKeys(me.id, store), "consent-required");
  equal(server.asked.length, length);
});

test("a second browser holds the same record and is not asked, and what it types goes back", async () => {
  const first = newBrowser();
  for (let n = 1; n <= 5; n++) first.record(verse(n));
  first.record(verse(6, "kjv"));
  await openKeys(me, first);
  await agreeToKeys(me.id, first);

  const second = newBrowser();
  second.record(verse(7));
  equal(await openKeys(me, second), "synced");
  deepEqual(
    finishes(second).map((row) => row.verse),
    [1, 2, 3, 4, 5, 6, 7],
  );
  deepEqual(finishes(second).slice(0, 6), finishes(first));
  equal(server.put.at(-1)!.rows.length, 1, "only its own verse is sent");
  equal(server.rows.map(expandVerse).length, 7);
});

test("the sentence accepted on the form counts for that address, once, and for a quarter of an hour", async (t) => {
  const store = newBrowser();
  store.record(verse(1));
  keysAgreement.onForm({ email: " Person@Example.com" });
  ok([...local.items].every((mark) => !/example/i.test(mark.join())));
  equal(await openKeys(me, store), "synced");
  equal(server.rows.length, 1);

  const marks = new Marks();
  const agreement = browserKeysAgreement(
    () => marks,
    () => null,
  );
  agreement.onForm({ email: me.email });
  agreement.arrived({ id: "other", email: "other@example.com" });
  equal(agreement.has("other"), false);
  const now = Date.now();
  t.after(() => mock.timers.setTime(now));
  mock.timers.setTime(now + 15 * 60_000 + 1);
  agreement.arrived(me);
  equal(agreement.has(me.id), false);
});

test("Google counts only in the tab that left for it, and only for an account that uses it", () => {
  const [marks, tab] = [new Marks(), new Marks()];
  const inTab = (own: Marks) =>
    browserKeysAgreement(
      () => marks,
      () => own,
    );
  const agreement = inTab(tab);
  agreement.onForm("google");
  inTab(new Marks()).arrived({ id: "b", google: true });
  equal(agreement.has("b"), false);
  agreement.arrived(null); // Back without signing in.
  agreement.arrived({ id: "c", google: true });
  equal(agreement.has("c"), false);
  agreement.onForm("google");
  agreement.arrived({ id: "d", google: true });
  equal(agreement.has("d"), true);
  agreement.forget("d");
  equal(agreement.has("d"), false);
});

test("where storage is blocked an agreement lasts until the page is left", () => {
  const blocked = () => {
    throw new Error("blocked");
  };
  const agreement = browserKeysAgreement(blocked, blocked);
  agreement.onForm("google");
  agreement.arrived({ id: "e", google: true });
  equal(agreement.has("e"), false);
  agreement.give("e");
  equal(agreement.has("e"), true);
});

test("a page of an account that is no longer signed in binds and sends nothing", async () => {
  for (const session of ["someone-else", null]) {
    const store = newBrowser();
    store.record(verse(1));
    keysAgreement.give(me.id);
    server.session = session;
    equal(await openKeys(me, store), "refused");
    equal(store.owner, null);
    deepEqual(server.puts(), []);
  }
});

test("signed out in another tab later, the next verse is refused and stays here", async () => {
  const store = newBrowser();
  keysAgreement.give(me.id);
  await openKeys(me, store);
  server.session = "someone-else";
  store.record(verse(1));
  equal(await syncKeys(me.id, store), "refused");
  equal(await settleKeys(me.id, store), "refused");
  equal((await store.unsent(me.id)).length, 1);
  deepEqual(server.rows, []);
});

test("without a connection nothing is lost, and the next call sends it", async () => {
  const store = newBrowser();
  keysAgreement.give(me.id);
  server.down = true;
  store.record(verse(1));
  equal(await openKeys(me, store), "unavailable");
  deepEqual(await settleKeys(me.id, store), { ...nothing, unsent: 1 });
  server.down = false;
  equal(await syncKeys(me.id, store), "synced");
  equal(await settleKeys(me.id, store), "sent");
  equal(server.rows.length, 1);
});

test("a batch the server does not take is not marked sent and is not tried in a loop", async () => {
  const store = newBrowser();
  keysAgreement.give(me.id);
  store.record(verse(1));
  server.status = 400;
  equal(await openKeys(me, store), "unavailable");
  equal(server.puts().length, 1);
  equal((await store.unsent(me.id)).length, 1);
});

test("an answer this page cannot read marks nothing sent, so nothing is lost by it", async () => {
  const store = newBrowser();
  keysAgreement.give(me.id);
  store.record(verse(1));
  const { finishedAt } = verse(1);
  for (const answer of [
    null,
    {},
    { notKept: {} },
    { notKept: [null] },
    { notKept: [{ finishedAt: String(finishedAt), reason: "pace" }] },
    { notKept: [{ finishedAt, reason: "a later reason" }] },
  ]) {
    server.answer = answer;
    equal(await openKeys(me, store), "unavailable");
    equal((await store.unsent(me.id)).length, 1, JSON.stringify(answer));
  }
  server.answer = { notKept: [{ finishedAt, reason: "overlap" }] };
  equal(await syncKeys(me.id, store), "synced");
  deepEqual(await settleKeys(me.id, store), { ...nothing, overlap: 1 });
  const { length } = server.puts();
  await syncKeys(me.id, store);
  equal(server.puts().length, length, "it is not sent again");
});

test("an erase tried again later takes no verse the person was not told about", async () => {
  const store = newBrowser();
  keysAgreement.give(me.id);
  await openKeys(me, store);
  server.down = true;
  store.record(verse(1));
  store.stuck = true;
  equal(await eraseKeys(me.id, store, 1), false);
  store.record(verse(2));
  store.stuck = false;
  await openKeys(null, store);
  equal(store.rows.length, 2);
  server.down = false;
  equal(await openKeys(me, store), "synced");
  equal(server.rows.length, 2);
});

test("one verse out of shape stays here and holds back no other", async () => {
  const store = newBrowser();
  keysAgreement.give(me.id);
  store.record({ ...verse(1), chapter: 0 });
  store.record(verse(2));
  equal(await openKeys(me, store), "synced");
  equal(server.rows.length, 1);
  equal((await store.unsent(me.id)).length, 1);
});

test("verses finished while others are being sent go in one more upload, not one each", async () => {
  const store = newBrowser();
  keysAgreement.give(me.id);
  await openKeys(me, store);
  const { promise: answered, resolve: answer } = Promise.withResolvers<void>();
  const { promise: begun, resolve: begin } = Promise.withResolvers<void>();
  mock.method(
    globalThis,
    "fetch",
    async (...args: Parameters<typeof server.fetch>) => {
      begin();
      await answered;
      return await server.fetch(...args);
    },
  );
  store.record(verse(1));
  const first = syncKeys(me.id, store);
  await begun;
  store.record(verse(2));
  const second = syncKeys(me.id, store);
  store.record(verse(3));
  const third = syncKeys(me.id, store);
  answer();
  deepEqual(await Promise.all([first, second, third]), [
    "synced",
    "synced",
    "synced",
  ]);
  deepEqual(
    server.put.map(({ rows }) => rows.length),
    [1, 2],
  );
});

test("an ordinary page reads on from the last one; once a day, or with nothing left here, it reads it all", async (t) => {
  const store = newBrowser();
  keysAgreement.give(me.id);
  for (let n = 1; n <= 5; n++) store.record(verse(n));
  await openKeys(me, store);
  /** What the next page of this browser asks for in the first translation. */
  const reads = async (page = new MemoryStore(store.rows, me.id)) => {
    server.asked = [];
    await openKeys(me, page);
    return server.asked.filter(
      (line) => line.endsWith("bsb") || /after/.test(line),
    );
  };
  const all = "GET /_/gutentype/keys?pack=bsb";
  equal((await reads())[0], all);
  deepEqual(await reads(), [`${all}&after=${verse(5).finishedAt}`]);

  const emptied = new MemoryStore([], me.id);
  equal((await reads(emptied))[0], all);
  equal(emptied.rows.length, 5);

  const now = Date.now();
  t.after(() => mock.timers.setTime(now));
  mock.timers.setTime(now + 25 * 3_600_000);
  equal((await reads())[0], all);

  local.setItem(
    "gutentype.keys-pulled.person.bsb",
    JSON.stringify({ after: "unknown", full: Date.now() }),
  );
  deepEqual((await reads()).slice(0, 2), [`${all}&after=unknown`, all]);
});

test("erasing leaves no keystroke and no place here; one the browser refused is done at the next opening", async () => {
  const store = newBrowser();
  keysAgreement.give(me.id);
  store.record(verse(1));
  await openKeys(me, store);
  await openKeys(me, new MemoryStore(store.rows, me.id));
  ok([...local.items.keys()].some((key) => key.includes("pulled")));
  store.stuck = true;
  equal(await eraseKeys(me.id, store), false);
  equal(store.rows.length, 1);
  store.stuck = false;
  equal(await openKeys(null, store), "signed-out");
  equal(store.rows.length, 0);
  deepEqual([...local.items.keys()], ["gutentype.keys-agreed.person"]);
});

test("a record read before an erase is not written after it", async () => {
  const store = newBrowser();
  keysAgreement.give(me.id);
  store.record(verse(1));
  await openKeys(me, store);
  const page = new MemoryStore([], me.id);
  mock.method(
    globalThis,
    "fetch",
    async (...args: Parameters<typeof server.fetch>) => {
      const response = await server.fetch(...args);
      await eraseKeys(me.id, page);
      return response;
    },
  );
  equal(await syncKeys(me.id, page), "unavailable");
  equal(page.rows.length, 0);
});

test("batches keep to one translation, a hundred entries and three megabytes", () => {
  const row = (n: number, pack: string, size = 1) =>
    ({ ...verse(n, pack), keys: ["é".repeat(size), [], []] }) as CompactVerse;
  const many = Array.from({ length: 250 }, (_, i) =>
    row(i + 1, i % 2 === 0 ? "bsb" : "kjv"),
  );
  deepEqual(
    [...batches(many)].map(({ pack, rows }) => [pack, rows.length]),
    [
      ["bsb", keysBatchSize],
      ["bsb", 25],
      ["kjv", keysBatchSize],
      ["kjv", 25],
    ],
  );
  const large = [1, 2, 3, 4].map((n) => row(n, "bsb", 600_000));
  const sizes = [...batches(large)].map(
    (batch) => new TextEncoder().encode(JSON.stringify(batch)).length,
  );
  equal(sizes.length, 2);
  ok(sizes.every((size) => size < keysBatchBytes + 100));
  deepEqual([...batches([])], []);
});
