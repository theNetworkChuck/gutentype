/*
 * The drill page (ISC-198, ISC-199, ISC-201), typed key by key. The drills and the pass rules are handed to it here, as
 * the plan words them, so these tests are about the page: the engine's own rules have tests of their own.
 */
import { after, afterEach, test, type TestContext } from "node:test";
import { daysStore } from "@gutentype/challenge";
import { drillPath, loadBook, loadLearn, Pack } from "@gutentype/content";
import {
  cleanRuns,
  createDrillStore,
  type Drill,
  type DrillBlocklist,
  type DrillRequest,
  type DrillStore,
  keysStore,
  type Keystroke,
  makeTypist,
  mostRounds,
  phraseAround,
  replay,
  type VerseDrill,
  type WordDrill,
  type WordRun,
} from "@gutentype/engine";
import { readProgress, useHistory, useHistoryScore } from "@gutentype/read";
import { type PageData } from "@keybr/pages-shared";
import { type Result, ResultContext } from "@keybr/result";
import {
  act,
  cleanup,
  fireEvent,
  render,
  waitFor,
} from "@testing-library/react";
import { useLocation } from "react-router";
import {
  deepEqual,
  equal,
  isNotNull,
  isNull,
  isTrue,
  notDeepEqual,
} from "rich-assert";
import { TestProviders } from "../providers.test-helper.tsx";
import { DrillPage, type DrillRules } from "./DrillPage.tsx";
import { dayText } from "./format.ts";

afterEach(() => {
  cleanup();
  delete (globalThis as any).__PAGE_DATA__;
});

after(() => {
  daysStore.close();
});

const place = { pack: "bsb", book: "acts", chapter: 13 };
const wordsOfActs: DrillRequest = { kind: "words", ...place };
const text = async (verse: number) =>
  (await loadBook(Pack.BSB, "acts")).chapters[12][verse - 1];

/** Words of Acts 13 inside their own phrases, as the engine makes them. */
async function wordDrill(
  words: readonly (readonly [verse: number, word: string])[],
): Promise<WordDrill> {
  const items = await Promise.all(
    words.map(async ([verse, word]) => {
      const all = await text(verse);
      const from = [...all.slice(0, all.indexOf(word))].length;
      isTrue(all.includes(word), word);
      return {
        ...place,
        verse,
        word,
        phrase: phraseAround(all, [from, from + [...word].length]),
        before: { speed: 200, misses: 2 },
      };
    }),
  );
  return { kind: "words", request: wordsOfActs, items };
}

/** The pass rule in the plan's words: three clean in a row, a miss inside the mark back to 0, round and round. */
function typeWord(run: WordRun, keys: readonly Keystroke[]): WordRun {
  const { at } = run;
  const { item } = run.words[at!];
  deepEqual(
    keys.map(({ expected }) => expected).join(""),
    item.phrase.text,
    "one key for each character of the phrase",
  );
  const [start, end] = item.phrase.mark;
  const misses = keys
    .slice(start, end)
    .filter(({ wrong }) => wrong !== undefined).length;
  const words = run.words.map((word, i) => {
    if (i !== at) return word;
    const clean = misses > 0 ? 0 : word.clean + 1;
    return {
      ...word,
      clean,
      passed: clean === cleanRuns,
      sentBack: misses > 0,
      drilled: { speed: 400, misses },
    };
  });
  const after = [...words.keys()].slice(at! + 1);
  const later = after.find((i) => !words[i].passed);
  if (later != null) return { words, at: later, round: run.round };
  const first = words.findIndex(({ passed }) => !passed);
  return first < 0 || run.round === mostRounds
    ? { words, at: null, round: run.round }
    : { words, at: first, round: run.round + 1 };
}

const rulesFor = (drill: Drill | null): DrillRules => ({
  makeDrill: () => drill,
  typeWord,
  passesVerse: (drill, { speed, misses }) =>
    drill.kind === "clean"
      ? misses <= drill.mostMisses
      : speed >= drill.leastSpeed,
});

const person = (id: string): PageData["user"] =>
  ({ id, name: id, email: null, externalId: [] }) as any;

let address = "";
function Address() {
  const { pathname, search, hash } = useLocation();
  address = pathname + search + hash;
  return null;
}

/** The page at an address, for a person or signed out. Every request it makes is written down. */
async function open(
  t: TestContext,
  {
    path = drillPath(wordsOfActs),
    drill = null as Drill | null,
    rules = rulesFor(drill),
    store = createDrillStore(null) as DrillStore,
    user = null as string | null,
  } = {},
) {
  cleanup();
  (globalThis as any).__PAGE_DATA__ = {
    user: user == null ? null : person(user),
    settings: null,
  };
  const requests: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init?: any) => {
    requests.push(`${init?.method ?? "GET"} ${url}`);
    return new Response(null, { status: 404 });
  });
  const r = render(
    <TestProviders path={path} user={user == null ? null : person(user)}>
      <DrillPage rules={rules} store={store} />
      <Address />
    </TestProviders>,
  );
  await waitFor(() => isNull(r.container.querySelector("progress")));
  await waitFor(() =>
    isNotNull(
      r.container.querySelector(
        "textarea, [data-gt=drill-result], [data-gt=drill-nothing]",
      ),
    ),
  );
  const part = (name: string) =>
    r.container.querySelector<HTMLElement>(`[data-gt="${name}"]`);
  return {
    ...r,
    requests,
    part,
    words: (name: string) =>
      part(name)?.textContent?.replace(/\s+/g, " ").trim() ?? null,
    /** How many clean in a row each word beside the text has. */
    standing: () =>
      [...r.container.querySelectorAll<HTMLElement>("li[data-clean]")].map(
        (li) => Number(li.dataset.clean),
      ),
    here: () => r.container.querySelector("li[aria-current] b")?.textContent,
  };
}

let clock = 1000;
/** Types a text to its end, with a wrong key before the characters at these places. */
function type(
  root: ParentNode,
  text: string,
  { miss = [] as readonly number[], ms = 150 } = {},
) {
  const press = (data: string) => {
    const event = new InputEvent("input", { inputType: "insertText", data });
    Object.defineProperty(event, "timeStamp", { value: (clock += ms) });
    fireEvent(root.querySelector("textarea")!, event);
  };
  for (const [i, char] of [...text].entries()) {
    if (miss.includes(i)) press("#");
    press(char);
  }
}

test("ISC-198: the pass mark is stated before a key is typed", async (t) => {
  const { words } = await open(t, {
    drill: await wordDrill([[19, "vanquished"]]),
  });
  equal(
    words("drill-pass-mark"),
    "Type the marked word clean 3 times in a row to pass it. A miss starts its count again.",
  );
});

test("ISC-198: a miss in the word puts its count to 0 and it comes round again; one beside it changes nothing", async (t) => {
  const drill = await wordDrill([
    [19, "vanquished"],
    [12, "astonished"],
  ]);
  const [first, second] = drill.items.map(({ phrase }) => phrase);
  const { container, standing, here, words, part } = await open(t, { drill });
  equal(here(), "vanquished");
  // The marked part is the word itself, where the text has it.
  equal(part("drill-mark")!.dataset.from, String(first.mark[0]));
  equal(part("drill-mark")!.dataset.to, String(first.mark[1]));

  type(container, first.text);
  equal(here(), "astonished");
  type(container, second.text, { miss: [second.mark[1] + 1] });
  deepEqual(standing(), [1, 1], "a miss outside the marked word");
  type(container, first.text);
  type(container, second.text);
  deepEqual(standing(), [2, 2]);
  type(container, first.text, { miss: [first.mark[0] + 2] });
  deepEqual(standing(), [0, 2], "two clean and a miss");
  isTrue(
    container
      .querySelector("li[data-clean='0']")!
      .textContent!.includes("sent back for another round"),
  );
  isNull(part("drill-back"), "nothing about it while another word is typed");
  type(container, second.text);
  deepEqual(standing(), [0, 3]);
  equal(here(), "vanquished");
  equal(
    words("drill-back"),
    "“vanquished” is back for another round. A key in it was missed, so its count starts again at 0.",
  );
  isTrue(
    part("drill-typing")!.textContent!.includes("1 of 2 passed"),
    part("drill-typing")!.textContent!,
  );
  type(container, first.text);
  isNull(part("drill-back"));
  type(container, first.text);
  isNull(part("drill-result"));
  type(container, first.text);
  await waitFor(() => isNotNull(part("drill-result")));
});

test("the places of one spot are told apart by their verses", async (t) => {
  const { items } = await wordDrill([
    [19, "vanquished"],
    [12, "astonished"],
  ]);
  const request: DrillRequest = {
    kind: "spot",
    spot: { level: "pattern", value: "after-comma" },
  };
  const { container, here, words } = await open(t, {
    path: drillPath(request),
    drill: {
      kind: "spot",
      request,
      items: items.map((item) => ({ ...item, word: ", " })),
    },
  });
  equal(here(), "Acts 13:19");
  for (const [i, { phrase }] of items.entries()) {
    type(container, phrase.text, i === 0 ? { miss: [phrase.mark[0]] } : {});
  }
  equal(
    words("drill-back"),
    "Acts 13:19 is back for another round. A key in the marked part was missed, so its count starts again at 0.",
  );
  for (let n = 0; n < 2; n++) {
    for (const { phrase } of items) type(container, phrase.text);
  }
  type(container, items[0].phrase.text);
  await waitFor(() =>
    deepEqual(
      [...container.querySelectorAll("tbody th")].map((th) => th.textContent),
      ["Acts 13:19", "Acts 13:12"],
    ),
  );
});

test("the mark stays on its word while wrong characters stand before it", async (t) => {
  const drill = await wordDrill([[19, "vanquished"]]);
  const [{ phrase }] = drill.items;
  const { container, part } = await open(t, { drill });
  const mark = () => {
    const { from, to } = part("drill-mark")!.dataset;
    const shown = [
      ...container.querySelector(".gt-typing-line [dir], [dir]")!.textContent!,
    ];
    return shown.slice(Number(from), Number(to)).join("");
  };
  equal(mark(), "vanquished");
  type(container, phrase.text.slice(0, 2));
  type(container, "##");
  equal(mark(), "vanquished");
});

test("ISC-199: a finished drill shows its result, keeps it over a reload, and shows it to nobody else", async (t) => {
  const store = createDrillStore(null);
  const drill = await wordDrill([[19, "vanquished"]]);
  const [{ phrase }] = drill.items;
  const first = await open(t, { drill, store, user: "reader-a" });
  for (let i = 0; i < cleanRuns; i++) type(first.container, phrase.text);
  await waitFor(() => isNotNull(first.part("drill-result")));
  const said = first.words("drill-result")!;
  isTrue(said.startsWith("Passed. 1 word."), said);
  isTrue(said.includes(dayText(Date.now())), said);
  isTrue(/was 40\.0\s*now 80\.0/.test(said), said);
  isTrue(said.includes("faster"), said);
  deepEqual(
    [...first.part("drill-result")!.querySelectorAll("a, button")].map(
      (way) => way.textContent,
    ),
    ["Go on in Read", "Drill it again", "Back to Learn"],
    "the account does not answer here, so where Read goes on is not known",
  );
  deepEqual(
    first.requests.filter((request) => !request.startsWith("GET ")),
    [],
    "ISC-201: the drill itself sends the account nothing",
  );
  const [result] = store.view("reader-a").results;
  equal(store.view("reader-a").results.length, 1);
  deepEqual(result.items, [
    {
      ...place,
      verse: 19,
      word: "vanquished",
      before: { speed: 200, misses: 2 },
      drilled: { speed: 400, misses: 0 },
      passed: true,
    },
  ]);
  isTrue(result.finished && result.passed);

  // The same address again, as a reload has it, with another drill made by now.
  const kept = address;
  isTrue(kept.endsWith(`#${result.id}`), kept);
  const other = await wordDrill([[12, "astonished"]]);
  const again = await open(t, {
    path: kept,
    drill: other,
    store,
    user: "reader-a",
  });
  equal(again.words("drill-result"), said);

  for (const user of ["reader-b", null]) {
    const theirs = await open(t, { path: kept, drill: other, store, user });
    isNull(theirs.part("drill-result"), String(user));
    isNull(theirs.part("drill-left"), String(user));
    equal(store.view(user).results.length, 0);
  }
});

test("ISC-199: Drill it again starts from the beginning and is kept beside the first", async (t) => {
  const store = createDrillStore(null);
  const drill = await wordDrill([[19, "vanquished"]]);
  const [{ phrase }] = drill.items;
  const { container, part, standing, getByRole } = await open(t, {
    drill,
    store,
  });
  for (let i = 0; i < cleanRuns; i++) type(container, phrase.text);
  await waitFor(() => isNotNull(part("drill-result")));
  equal(part("drill-next")!.textContent, "Go on to John 1");
  equal(part("drill-next")!.getAttribute("href"), "/read/john/1?verse=1");
  fireEvent.click(getByRole("button", { name: "Drill it again" }));
  await waitFor(() => deepEqual(standing(), [0]));
  isNull(part("drill-left"));
  equal(address, drillPath(wordsOfActs));
  type(container, phrase.text);
  deepEqual(
    store.view(null).results.map(({ finished }) => finished),
    [true, false],
  );
});

test("ISC-199: a drill left partway keeps the words passed and says it was not finished", async (t) => {
  const store = createDrillStore(null);
  const drill = await wordDrill([
    [19, "vanquished"],
    [12, "astonished"],
  ]);
  const [first, second] = drill.items.map(({ phrase }) => phrase);
  const { container } = await open(t, { drill, store });
  for (let i = 0; i < cleanRuns; i++) {
    type(container, first.text);
    if (i < cleanRuns - 1) type(container, second.text);
  }
  const [result] = store.view(null).results;
  equal(result.finished, false);
  equal(result.passed, false);
  deepEqual(
    result.items.map(({ passed }) => passed),
    [true, false],
  );

  const back = await open(t, { drill, store });
  equal(
    back.words("drill-left"),
    `Your drill on ${dayText(result.at)} was not finished. 1 of 2 words passed: “vanquished”. This one starts from the beginning.`,
  );
  equal(back.part("drill-left")!.querySelector(".gt-sym") != null, true);
  deepEqual(back.standing(), [0, 0]);
  type(back.container, first.text);
  isNull(back.part("drill-left"));
});

const verseDrill = async (kind: "clean" | "fast"): Promise<VerseDrill> => ({
  ...place,
  verse: 52,
  text: await text(52),
  before: { speed: 300, misses: 5 },
  finishedAt: new Date(2026, 10, 3, 12).getTime(),
  request: { kind },
  ...(kind === "clean"
    ? { kind, mostMisses: 1 }
    : { kind, leastSpeed: 66 * 5 }),
});

test("ISC-198, ISC-199: the clean verse states its mark, holds to it and keeps each try", async (t) => {
  const store = createDrillStore(null);
  const drill = await verseDrill("clean");
  const { container, part, words, getByRole } = await open(t, {
    path: drillPath({ kind: "clean" }),
    drill,
    store,
  });
  equal(words("drill-pass-mark"), "Pass: 1 miss at most");
  isTrue(part("drill-typing")!.textContent!.includes("5 misses on Nov 3"));
  isNull(part("drill-verse-result"));

  type(container, drill.text, { miss: [3, 9] });
  await waitFor(() =>
    equal(
      words("drill-verse-result"),
      "Not yet. Go again. 2 misses, 5 before. fewer misses",
    ),
  );
  equal(
    getByRole("link", { name: "Back to Learn" }).className.includes("--main"),
    false,
  );
  type(container, drill.text, { miss: [3] });
  await waitFor(() =>
    equal(
      words("drill-verse-result"),
      "Passed. 1 miss, 5 before. fewer misses",
    ),
  );
  isNotNull(
    part("drill-verse-result")!.querySelector("[data-way=up] [data-sym=up]"),
  );
  isNotNull(part("drill-next"));
  deepEqual(
    store.view(null).results.map(({ finished, passed, items }) => ({
      finished,
      passed,
      word: items[0].word,
      verse: items[0].verse,
      misses: items[0].drilled!.misses,
    })),
    [
      { finished: true, passed: false, word: null, verse: 52, misses: 2 },
      { finished: true, passed: true, word: null, verse: 52, misses: 1 },
    ],
  );
  const again = await open(t, { path: address, drill, store });
  equal(
    again.words("drill-verse-result"),
    "Passed. 1 miss, 5 before. fewer misses",
  );
});

test("ISC-198: the faster verse states its speed, fails under it and passes at it", async (t) => {
  const drill = await verseDrill("fast");
  const { container, part, words } = await open(t, {
    path: drillPath({ kind: "fast" }),
    drill,
  });
  equal(words("drill-pass-mark"), "Pass: 66 words a minute");
  isTrue(part("drill-typing")!.textContent!.includes("60.0 on Nov 3"));
  type(container, drill.text, { ms: 250 });
  await waitFor(() =>
    isTrue(words("drill-verse-result")!.startsWith("Not yet. Go again. 4")),
  );
  isTrue(words("drill-verse-result")!.endsWith("60.0 before. slower"));
  type(container, drill.text, { ms: 150 });
  await waitFor(() =>
    isTrue(words("drill-verse-result")!.startsWith("Passed. 8")),
  );
  isTrue(words("drill-verse-result")!.endsWith("60.0 before. faster"));
});

test("ISC-201: a drill adds its minutes to today and changes nothing else", async (t) => {
  const today = () => daysStore.view().days.at(-1)?.minutes ?? 0;
  // Time enough for what a page keeps for a second.
  const settle = () =>
    act(async () => new Promise((resolve) => setTimeout(resolve, 1100)));
  await settle();
  const typedBefore = today();
  const words = await wordDrill([[19, "vanquished"]]);
  const verse = await verseDrill("clean");
  const drills = await open(t, { drill: words });
  // Three times the phrase with 3 seconds a key, and the verse once: what Read would count, too.
  let ms = 0;
  for (let i = 0; i < cleanRuns; i++) {
    type(drills.container, words.items[0].phrase.text, { ms: 3000 });
    ms += (words.items[0].phrase.text.length - 1) * 3000;
  }
  await waitFor(() => isNotNull(drills.part("drill-result")));
  const requests = [...drills.requests];
  const clean = await open(t, {
    path: drillPath({ kind: "clean" }),
    drill: verse,
  });
  type(clean.container, verse.text, { ms: 3000 });
  ms += (verse.text.length - 1) * 3000;
  await waitFor(() => isNotNull(clean.part("drill-verse-result")));
  requests.push(...clean.requests);
  await settle();
  await keysStore.settled();
  await readProgress.settled();
  const added = (today() - typedBefore) * 60_000;
  isTrue(Math.abs(added - ms) < 1000, `${added} for ${ms}`);

  for (const { id } of Pack.ALL) deepEqual(readProgress.rows(id), []);
  equal(keysStore.getSnapshot().records.length, 0);
  deepEqual(requests, [], "signed out, nothing is sent");
});

test("ISC-197: the drill is made with the beginner's lists of the translation it is for", async (t) => {
  const asked: [DrillRequest, DrillBlocklist][] = [];
  const rules: DrillRules = {
    ...rulesFor(null),
    makeDrill(request, _history, blocked) {
      asked.push([request, blocked]);
      return null;
    },
  };
  for (const [request, pack] of [
    [{ kind: "words", pack: "kjv", book: "acts", chapter: 13 }, Pack.KJV],
    [{ kind: "clean" }, Pack.BSB],
  ] as const) {
    asked.length = 0;
    await open(t, { path: drillPath(request), rules });
    const { blocklist, divineNames } = await loadLearn(pack);
    deepEqual(asked[0], [request, { pack: pack.id, blocklist, divineNames }]);
  }
});

test("ISC-192: with nothing to drill the page says so and shows no number", async (t) => {
  for (const [path, words] of [
    ["/learn/drill", "This address names no drill. Learn lists yours."],
    [
      "/learn/drill?drill=words&pack=none&book=acts&chapter=13",
      "This address names no drill. Learn lists yours.",
    ],
    [
      drillPath({ kind: "clean" }),
      "A drill is made from the verses you type in Read, and this browser has none in this translation yet.",
    ],
  ]) {
    const { part, words: said, getByRole } = await open(t, { path });
    equal(said("drill-nothing"), words);
    isNull(part("drill-typing"));
    equal(
      getByRole("link", { name: "Back to Learn" }).getAttribute("href"),
      "/learn",
    );
  }
  // A verse typed before keystrokes were kept: the way to bring them.
  readProgress.record({
    ...place,
    verse: 1,
    speed: 400,
    accuracy: 0.98,
    ts: Date.now(),
  });
  const { words, getByRole } = await open(t);
  equal(
    words("drill-nothing"),
    "There is nothing here to drill now. This browser does not have the keystrokes of 1 verse you typed. See where your keystrokes are",
  );
  equal(
    getByRole("link", { name: /your keystrokes are/ }).getAttribute("href"),
    "/learn#keys",
  );
});

test("ISC-201: a drill leaves the score, the history, Keybr's results and the counters as they were", async (t) => {
  const typist = makeTypist({ seed: 201, missRate: 0.05 });
  const now = Date.now();
  const readVerse = async (verse: number) => {
    const at = { ...place, verse };
    const record = typist.verse(at, await text(verse), now - 60_000 * verse);
    const { speed, accuracy } = replay(record);
    act(() => {
      readProgress.record({ ...at, speed, accuracy, ts: record.finishedAt });
      keysStore.record(record);
    });
  };
  for (let verse = 2; verse <= 31; verse++) await readVerse(verse);

  // What every other page shows of the person, drawn beside the drill.
  let shown: unknown;
  const appended: Result[] = [];
  function Others() {
    const score = useHistoryScore();
    const { history, rows } = useHistory();
    shown = { score, typings: history.typings, rows };
    return null;
  }
  const seen = () => structuredClone(shown) as { score: { state: string } };
  const requests: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init?: any) => {
    requests.push(`${init?.method ?? "GET"} ${url}`);
    return new Response(null, { status: 404 });
  });
  const page = (request: DrillRequest, drill: Drill) => {
    cleanup();
    return render(
      <TestProviders path={drillPath(request)}>
        <ResultContext.Provider
          value={{
            results: [],
            appendResults: (results) => {
              appended.push(...results);
            },
            clearResults: () => {},
          }}
        >
          <DrillPage rules={rulesFor(drill)} store={createDrillStore(null)} />
          <Others />
        </ResultContext.Provider>
      </TestProviders>,
    ).container;
  };

  const words = await wordDrill([[19, "vanquished"]]);
  const typed: [DrillRequest, Drill, string, number][] = [
    [wordsOfActs, words, words.items[0].phrase.text, cleanRuns],
    ...(await Promise.all(
      (["clean", "fast"] as const).map(
        async (kind): Promise<[DrillRequest, Drill, string, number]> => {
          const drill = await verseDrill(kind);
          return [drill.request, drill, drill.text, 1];
        },
      ),
    )),
  ];
  for (const [request, drill, phrase, times] of typed) {
    const container = page(request, drill);
    await waitFor(() => {
      isNotNull(container.querySelector("textarea"));
      equal(seen().score.state, "ready");
    });
    // The text area listens from its effects on, which can come after it is drawn.
    await act(async () => {});
    const before = seen();
    for (let i = 0; i < times; i++) type(container, phrase);
    await waitFor(() =>
      isNotNull(
        container.querySelector(
          "[data-gt=drill-result], [data-gt=drill-verse-result]",
        ),
      ),
    );
    await keysStore.settled();
    await readProgress.settled();
    deepEqual(seen(), before, request.kind);
  }
  deepEqual(appended, []);
  deepEqual(
    requests.filter((request) => !request.startsWith("GET ")),
    [],
    "a counter is raised by a POST",
  );

  // A verse typed in Read is seen, so a drill that counted as one would have been.
  const before = seen();
  await readVerse(32);
  notDeepEqual(seen().score, before.score);
  notDeepEqual(seen(), before);
});
