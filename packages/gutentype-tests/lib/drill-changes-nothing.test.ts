/*
 * ISC-201: a drill changes nothing but today's minutes. A signed-in person types in Read, then does ten drills with the
 * parts that the drill page is made of, against the site's own server. All that the browser and the server hold is
 * compared before and after, and one verse typed in Read shows that the comparison would have seen it.
 */
import { afterEach, beforeEach, mock, test } from "node:test";
import { Application } from "@fastr/core";
import { loadBook, loadLearn, Pack } from "@gutentype/content";
import {
  coachSpots,
  createDrillStore,
  createKeysStore,
  type Drill,
  type DrillRequest,
  type DrillResultItem,
  drillsDbName,
  historyOf,
  keysAgreement,
  makeDrill,
  openKeys,
  passesVerse,
  score,
  spots,
  startWords,
  syncKeys,
  type TypedVerse,
  typeWord,
  type VerseFacts,
  type VerseLocation,
  verseNumbers,
  type WordDrill,
} from "@gutentype/engine";
import { Model } from "objection";
import { deepEqual, equal, isNotNull, isTrue, notDeepEqual } from "rich-assert";
import { read } from "./read-lane.ts";
import { findUser, kMain, startApp, TestContext } from "./server-harness.ts";

// After the line above, which brings the browser that the day store looks for.
const { daysAgreement, DaysStore } = await import("@gutentype/challenge");

const context = new TestContext();
const noon = Date.parse("2027-03-01T12:00:00Z");
mock.timers.enable({ apis: ["Date"], now: noon });

const acts = await loadBook(Pack.BSB, "acts");
const blocked = { pack: "bsb", ...(await loadLearn(Pack.BSB)) };
const facts: VerseFacts = {
  versesIn: ({ chapter }) => acts.chapters[chapter - 1].length,
  textOf: ({ chapter, verse }) =>
    acts.chapters[chapter - 1]?.[verse - 1] || null,
};
const verseAt = (verse: number): VerseLocation => ({
  ...{ pack: "bsb", book: "acts", chapter: 13, verse },
});

const page = globalThis as { __PAGE_DATA__?: unknown };

async function newBrowser() {
  delete page.__PAGE_DATA__;
  localStorage.clear();
  for (const { name } of await indexedDB.databases()) {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.deleteDatabase(name!);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error(`${name} is still open`));
    });
  }
}
beforeEach(newBrowser);
afterEach(newBrowser);

const asked = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

/** Every row of every database of the browser, and all of its local storage. */
async function browserHolds(): Promise<Record<string, unknown>> {
  const all: Record<string, unknown> = {
    localStorage: Object.entries({ ...localStorage }).sort(),
  };
  for (const { name } of await indexedDB.databases()) {
    const db = await asked(indexedDB.open(name!));
    for (const store of db.objectStoreNames) {
      const rows = db.transaction(store).objectStore(store);
      all[`${name}/${store}`] = await asked(rows.getAll());
    }
    db.close();
  }
  return all;
}

/** Every row of every table of the server. */
async function serverHolds(): Promise<Record<string, unknown>> {
  const knex = Model.knex();
  const tables: { name: string }[] = await knex("sqlite_master")
    .where({ type: "table" })
    .select("name")
    .orderBy("name");
  const all: Record<string, unknown> = {};
  for (const { name } of tables) all[`table ${name}`] = await knex(name);
  return all;
}

/** Where today's minutes are: the only thing of a drill that is kept beside the drill itself. */
const isDays = (name: string) =>
  name.startsWith("gutentype-daily/") || name === "table gutentype_day";
const isDrills = (name: string) => name.startsWith(`${drillsDbName}/`);

const changed = (
  before: Record<string, unknown>,
  after: Record<string, unknown>,
) =>
  [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((name) => {
      const [a = [], b = []] = [before[name], after[name]];
      return JSON.stringify(a) !== JSON.stringify(b);
    })
    .sort();

/** One browser of a signed-in person who agreed to everything, on the site's own server. */
async function site(t: { after: (fn: () => unknown) => void }) {
  mock.timers.setTime(noon);
  const request = startApp(context.get(Application, kMain));
  const user = await findUser("user1@keybr.com");
  await request.become(user.id!);
  const { id } = user.toDetails();
  page.__PAGE_DATA__ = { user: user.toDetails(), settings: null };
  const requests: string[] = [];
  // One after the other: the test server keeps its sessions in files, which two requests at once would both rename.
  let tail: Promise<unknown> = Promise.resolve();
  const ask = (path: string, init: RequestInit = {}): Promise<Response> => {
    requests.push(`${init.method ?? "GET"} ${path}`);
    const answer = tail.then(() => answerTo(path, init));
    tail = answer.catch(() => {});
    return answer;
  };
  const answerTo = async (path: string, init: RequestInit) => {
    const method = init.method ?? "GET";
    let call =
      method === "PUT"
        ? request.PUT(path)
        : method === "POST"
          ? request.POST(path)
          : request.GET(path);
    for (const [name, value] of Object.entries(init.headers ?? {})) {
      call = call.header(name, value as string);
    }
    const { status, body } = await (method === "GET"
      ? call.send()
      : call.send((init.body as string) ?? ""));
    const text = await body.text();
    return new Response(status === 204 ? null : text, { status });
  };
  const fetching = mock.method(globalThis, "fetch", ask);
  daysAgreement.give(id);
  keysAgreement.give(id);

  const verses = new read.ReadProgressStore();
  await verses.load("bsb");
  const keys = createKeysStore();
  await openKeys({ id }, keys);
  const drills = createDrillStore();
  await drills.load(id);
  const days = new DaysStore({ sendEveryMs: 60_000 });
  await days.load();
  await days.setGoal(30);
  t.after(() => {
    days.close();
    fetching.mock.restore();
    daysAgreement.forget(id);
    keysAgreement.forget(id);
  });

  const minutes = new read.VerseMinutes(days);
  let clock = 1000;
  let typedMs = 0;
  /** A text typed key by key, with `ms` a key, and the wrong key first at each of these places. */
  const typeText = (
    verse: VerseLocation,
    text: string,
    { ms = 200, wrong = [] as readonly number[] } = {},
  ) => {
    const session = new read.VerseSession(verse, text);
    minutes.begin();
    clock += 60_000;
    let last: ReturnType<typeof session.onInput> | null = null;
    const key = (codePoint: number) => {
      clock += ms;
      mock.timers.setTime(noon + clock);
      minutes.key(clock);
      last = session.onInput({
        type: "input",
        timeStamp: clock,
        inputType: "appendChar",
        codePoint,
        timeToType: ms,
      });
    };
    let first = true;
    for (const [i, char] of [...text].entries()) {
      const typed = char.replace(/[‘’]/, "'").replace(/[“”]/, '"');
      if (wrong.includes(i)) {
        key("#".codePointAt(0)!);
        if (!first) typedMs += ms;
        first = false;
      }
      key(typed.codePointAt(0)!);
      if (!first) typedMs += ms;
      first = false;
    }
    const { row, record } = last!;
    isNotNull(row);
    isNotNull(record);
    return { row: row!, record: record! };
  };
  return {
    id,
    days,
    drills,
    requests,
    typeText,
    typedMs: () => typedMs,
    /** A verse typed on the Read page. */
    readVerse: async (
      verse: number,
      how: { ms?: number; wrong?: number[] },
    ) => {
      const text = acts.chapters[12][verse - 1];
      const { row, record } = typeText(verseAt(verse), text, how);
      read.finishVerse(verses, row, Pack.BSB);
      keys.record(record);
      await syncKeys(id, keys);
      await verses.settled();
    },
    /** Everything there is: what is stored, and what the pages make of it. */
    holds: async () => {
      minutes.flush();
      await days.flush();
      await keys.settled();
      await verses.settled();
      const { records } = keys.getSnapshot();
      const history = historyOf(verses.rows("bsb"), records, facts);
      return {
        browser: await browserHolds(),
        server: await serverHolds(),
        history,
        reads: {
          score: score(records),
          spots: [spots(records), coachSpots(history)],
        },
      };
    },
  };
}

test("ten drills add their minutes to today, and nothing else in the browser or on the server is another", async (t) => {
  const me = await site(t);
  // Enough verses for a score.
  for (let verse = 1; verse <= 26; verse++)
    await me.readVerse(verse, { ms: 150 + verse * 5, wrong: [verse, 12] });
  const before = await me.holds();
  equal(before.history.typings.length, 26);
  isNotNull(before.reads.score.score);
  const minutesBefore = me.days.view().days.at(-1)!.minutes;
  const typedBefore = me.typedMs();
  me.requests.length = 0;

  const place = { pack: "bsb", book: "acts", chapter: 13 };
  const spot = (value: string): DrillRequest => ({
    kind: "spot",
    spot: { level: "pattern", value: "after-comma" },
    ...(value === "capitals" && {
      spot: { level: "symbol", value: "capitals" } as const,
    }),
  });
  const requests: DrillRequest[] = [
    spot("after-comma"),
    { kind: "clean" },
    { kind: "fast" },
    spot("capitals"),
    { kind: "words", ...place },
  ];
  const drillFor = (request: DrillRequest): Drill => {
    const made = makeDrill(request, before.history, blocked);
    if (made != null || request.kind !== "words") return made!;
    // No word of the chapter costs more than the others: the words of the comma's places do as well.
    const { items } = drillFor(spot("after-comma")) as WordDrill;
    return { kind: "words", request, items };
  };
  for (let n = 0; n < 10; n++) {
    const request = requests[n % requests.length];
    const drill = drillFor(request);
    isNotNull(drill, request.kind);
    let items: DrillResultItem[];
    let passed: boolean;
    if ("items" in drill) {
      let run = startWords(drill);
      while (run.at != null) {
        const { item, clean } = run.words[run.at];
        // Now and then a miss inside the mark, so words come round again.
        const wrong =
          run.round === 1 && clean === 0 ? [item.phrase.mark[0]] : [];
        const { record } = me.typeText(item, item.phrase.text, { wrong });
        run = typeWord(run, record.keys);
      }
      items = run.words.map(({ item, drilled, passed }) => ({
        ...{ pack: item.pack, book: item.book, chapter: item.chapter },
        ...{ verse: item.verse, word: item.word, before: item.before },
        ...{ drilled, passed },
      }));
      passed = items.every(({ passed }) => passed);
    } else {
      const { record } = me.typeText(drill, drill.text, { ms: 150 });
      const { speed, missed } = verseNumbers(record);
      passed = passesVerse(drill, { speed, misses: missed });
      const { pack, book, chapter, verse, before } = drill;
      items = [
        {
          ...{ pack, book, chapter, verse, word: null, before, passed },
          drilled: { speed, misses: missed },
        },
      ];
    }
    await me.drills.keep(me.id, {
      ...{ id: `d${n}`, at: Date.now(), request, finished: true },
      ...{ passed, items },
    });
  }
  equal(me.drills.view(me.id).results.length, 10);

  const after = await me.holds();
  deepEqual(changed(before.browser, after.browser).filter(not(isDays)), [
    "gutentype-drills/drills",
  ]);
  deepEqual(changed(before.server, after.server), ["table gutentype_day"]);
  deepEqual(after.history.typings, before.history.typings);
  deepEqual(after.reads, before.reads);

  // The minutes are Read's own count, sent under the account and in the only request there was.
  const [sent, ...more] = new Set(me.requests);
  deepEqual([sent, more], ["PUT /_/gutentype/days", []]);
  const added = me.days.view().days.at(-1)!.minutes - minutesBefore;
  const typed = (me.typedMs() - typedBefore) / 60_000;
  isTrue(typed > 1);
  isTrue(Math.abs(added - typed) < 0.02, `${added} minutes for ${typed}`);

  // A verse typed in Read is seen everywhere that a drill must not be.
  await me.readVerse(31, { ms: 170, wrong: [5] });
  const control = await me.holds();
  const seen = [
    ...changed(after.browser, control.browser),
    ...changed(after.server, control.server),
  ].filter(not(isDays));
  equal(seen.some(isDrills), false);
  for (const table of ["gutentype_read_progress", "gutentype_keystrokes"])
    isTrue(seen.includes(`table ${table}`), `${table} in ${seen.join(", ")}`);
  isTrue(seen.filter((name) => !name.startsWith("table ")).length >= 2);
  equal(control.history.typings.length, 27);
  notDeepEqual(control.reads, after.reads);
});

function not<T>(is: (value: T) => boolean) {
  return (value: T): boolean => !is(value);
}

/** The records are the drill's alone: nothing of the engine keeps one behind the page's back. */
test("a typed phrase goes through the pass rule without being kept", async (t) => {
  const me = await site(t);
  await me.readVerse(14, { ms: 200, wrong: [4] });
  const before = await me.holds();
  const text = acts.chapters[12][13];
  const { record }: { record: TypedVerse } = me.typeText(verseAt(14), text);
  equal(record.keys.length, [...text].length);
  const after = await me.holds();
  deepEqual(changed(before.browser, after.browser).filter(not(isDays)), []);
  deepEqual(changed(before.server, after.server).filter(not(isDays)), []);
});
