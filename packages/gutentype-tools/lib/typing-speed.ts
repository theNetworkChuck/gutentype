import { readFile, writeFile } from "node:fs/promises";
import { cpus, loadavg } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import {
  compactVerse,
  keysDbName,
  keysStoreName,
  makeTypist,
  score,
} from "@gutentype/engine";
import { Browser, type Page } from "./browser.ts";

/*
 * ISC-89: what one keystroke costs the page's main thread, from keydown to the commit that shows it.
 * The method, and what "commit" means here, is in `docs/TYPING-SPEED.md`.
 */

export type TraceEvent = {
  readonly name: string;
  readonly ph: string;
  readonly pid: number;
  readonly tid: number;
  /** Wall clock, in microseconds. */
  readonly ts: number;
  readonly dur?: number;
  /** The thread's own CPU clock, in microseconds: it stands still while another process has the core. */
  readonly tts?: number;
  readonly tdur?: number;
  readonly args?: { readonly data?: { readonly type?: string } };
};

export type KeyCost = {
  /** Main-thread CPU time from keydown to the end of the commit, in milliseconds. This is the number compared. */
  readonly cpu: number;
  /** The same work on the wall clock, in milliseconds: the main thread's busy time, the wait for a frame left out. */
  readonly busy: number;
};

export type Summary = {
  readonly keys: number;
  readonly median: number;
  readonly p95: number;
};

export type Run = {
  readonly page: string;
  readonly cpu: Summary;
  readonly busy: Summary;
  /** The machine's one-minute load average before and after the run. */
  readonly load: readonly [before: number, after: number];
};

/** What the numbers depend on besides the site: they are compared only with numbers taken with the same ones. */
export type Bench = {
  readonly browser: string;
  readonly machine: string;
};

export type Report = Bench & {
  readonly date: string;
  readonly runs: readonly Run[];
};

/** The pages measured, and the keys typed on each: the first ones warm the page up and are not counted. */
export const pages = ["/learn", "/read/john/1"] as const;
export const warmUpKeys = 20;
export const countedKeys = 200;
export const runsPerPage = 3;
/** How much slower than the slowest baseline run is still a pass. */
export const allowance = 1.1;

const keyEveryMs = 160;
const keyHeldMs = 60;

/** The value below which a share of the values falls (nearest rank). */
export function percentile(values: readonly number[], share: number): number {
  if (values.length === 0) {
    throw new Error("No values");
  }
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(share * sorted.length) - 1)];
}

export function summarize(values: readonly number[]): Summary {
  const round = (value: number) => Math.round(value * 1000) / 1000;
  return {
    keys: values.length,
    median: round(percentile(values, 0.5)),
    p95: round(percentile(values, 0.95)),
  };
}

/** The keys that type the text on the screen: Keybr draws a space as a mark, and plain quotes type curly ones. */
export function keysFor(text: string): string[] {
  return [...text]
    .map((char) => {
      switch (char) {
        case "":
        case "":
        case " ":
          return " ";
        case "‘":
        case "’":
          return "'";
        case "“":
        case "”":
          return '"';
        case "–":
        case "—":
          return "-";
        default:
          return char;
      }
    })
    .filter((char) => char !== "\n");
}

const end = ({ ts, dur = 0 }: TraceEvent) => ts + dur;
const cpuEnd = ({ tts = 0, tdur = 0 }: TraceEvent) => tts + tdur;
const isDispatch = ({ name, args }: TraceEvent, type: string) =>
  name === "EventDispatch" && args?.data?.type === type;

/** What each keystroke in a trace cost, in the order they were typed. Throws when a key has no input or commit. */
export function keyCosts(trace: readonly TraceEvent[]): KeyCost[] {
  const first = trace.find((event) => isDispatch(event, "keydown"));
  if (first == null) {
    throw new Error("The trace has no keydown");
  }
  const main = trace
    .filter(({ pid, tid }) => pid === first.pid && tid === first.tid)
    .sort((a, b) => a.ts - b.ts);
  const tasks = main.filter(({ name }) => name === "RunTask");
  const inputs = main.filter((event) => isDispatch(event, "input"));
  const commits = main.filter(
    ({ name, ph }) => name === "Commit" && ph === "X",
  );
  const keys = main.filter((event) => isDispatch(event, "keydown"));
  return keys.map((key, index) => {
    const limit = keys[index + 1]?.ts ?? Infinity;
    const input = inputs.find(({ ts }) => ts >= key.ts && ts < limit);
    if (input == null) {
      throw new Error(`Key ${index + 1} typed nothing`);
    }
    const commit = commits.find(({ ts }) => ts >= end(input) && ts < limit);
    if (commit == null) {
      throw new Error(`Key ${index + 1} was never committed`);
    }
    let cpu = 0;
    let busy = 0;
    let last = -Infinity;
    for (const task of tasks) {
      if (end(task) <= key.ts || end(task) <= last) {
        continue; // Before the key, or inside a task already counted.
      }
      if (task.ts >= end(commit)) {
        break;
      }
      const holdsKey = task.ts <= key.ts;
      const holdsCommit = end(task) >= end(commit);
      cpu +=
        (holdsCommit ? cpuEnd(commit) : cpuEnd(task)) -
        (holdsKey ? (key.tts ?? 0) : (task.tts ?? 0));
      busy +=
        (holdsCommit ? end(commit) : end(task)) - (holdsKey ? key.ts : task.ts);
      last = end(task);
    }
    return { cpu: cpu / 1000, busy: busy / 1000 };
  });
}

/** The one line of text beside the hidden input that takes the keys. */
const currentLine = `(() => {
  for (let e = document.querySelector("textarea"); e != null; e = e.parentElement) {
    const line = e.querySelector('div[dir]');
    if (line != null) return line;
  }
  return null;
})()`;

/** The text being typed now. */
export const currentText = `(${currentLine}?.textContent ?? null)`;

/** Whether the text being typed has this many letters typed, every one of them right the first time. */
const allRight = (letters: number) => `(() => {
  const line = ${currentLine};
  if (line == null || line.querySelector('span[style*="--textinput--miss__color"]') != null) return false;
  const hits = [...line.querySelectorAll('span[style*="--textinput--hit__color"]')];
  return hits.reduce((sum, { textContent }) => sum + [...textContent].length, 0) === ${letters};
})()`;

/** Keeps what the next key types into the page, for `caughtKey` to read. */
const catchKey = `document.addEventListener(
  "input",
  ({ data }) => { globalThis.gutentypeCaughtKey = data; },
  { capture: true, once: true },
)`;
const caughtKey = "globalThis.gutentypeCaughtKey";

const isFocused = `document.activeElement?.tagName === "TEXTAREA"`;

async function startTyping(page: Page, url: string): Promise<void> {
  await page.goTo(url);
  await page.until(currentText);
  await page.evaluate(`document.querySelector("textarea").focus()`);
  await page.until(isFocused);
  await delay(1000); // Let the page settle: charts, fonts and the first saved settings.
}

/**
 * Types the given number of keys, a lesson or a verse after another. Throws when the page took one of them for a wrong
 * one. The last key of a text takes it off the screen, and any miss with it. So before that key every letter must have
 * been typed right, and the key itself must reach the page as the one that was pressed.
 */
export async function typeTexts(
  page: Pick<Page, "until" | "evaluate" | "press">,
  count: number,
  everyMs = keyEveryMs,
): Promise<void> {
  const check = async (expression: string) => {
    if (!(await page.evaluate<boolean>(expression))) {
      throw new Error("The script typed a wrong key");
    }
  };
  let typed = 0;
  let text = "";
  let letters = 0;
  while (typed < count) {
    text = await page.until<string>(
      `(${currentText}) !== ${JSON.stringify(text)} && ${currentText}`,
    );
    const keys = keysFor(text).slice(0, count - typed);
    letters = keys.length;
    for (const [index, key] of keys.entries()) {
      const isLast = index === keys.length - 1;
      if (isLast) {
        await check(allRight(index));
        await page.evaluate(catchKey);
      }
      const started = Date.now();
      await page.press(key, keyHeldMs);
      typed += 1;
      await delay(Math.max(0, everyMs - (Date.now() - started)));
      if (isLast) {
        await check(`${caughtKey} === ${JSON.stringify(key)}`);
      }
    }
  }
  // The text is still there when the keys ran out inside it, or when the page did not take the last one.
  await check(
    `${currentText} !== ${JSON.stringify(text)} || ${allRight(letters)}`,
  );
}

/** Types the given number of keys and returns what each one cost. */
async function typeAndTrace(page: Page, count: number): Promise<KeyCost[]> {
  const { connection } = page;
  const trace: TraceEvent[] = [];
  let finish = () => {};
  const finished = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const stop = connection.listen(({ method, params }) => {
    if (method === "Tracing.dataCollected") {
      trace.push(...(params.value as TraceEvent[]));
    } else if (method === "Tracing.tracingComplete") {
      finish();
    }
  });
  await connection.call("Tracing.start", {
    transferMode: "ReportEvents",
    traceConfig: {
      includedCategories: [
        "devtools.timeline",
        "disabled-by-default-devtools.timeline",
      ],
    },
  });
  try {
    await typeTexts(page, count);
  } finally {
    await connection.call("Tracing.end");
    await Promise.race([
      finished,
      delay(30_000, null, { ref: false }).then(() => {
        throw new Error("The trace did not finish in 30 seconds");
      }),
    ]);
    stop();
  }
  return keyCosts(trace);
}

const displayedScore = `Number(document.querySelector('[data-gt="score"]')?.dataset.score)`;

async function measure(
  page: Page,
  origin: string,
  path: string,
  initialScore?: number,
): Promise<Run> {
  const before = loadavg()[0];
  await startTyping(page, new URL(path, origin).href);
  if (initialScore != null)
    await page.until(`${displayedScore} === ${initialScore}`);
  const costs = await typeAndTrace(page, warmUpKeys + countedKeys);
  if (costs.length !== warmUpKeys + countedKeys) {
    throw new Error(`${path}: ${costs.length} keys in the trace`);
  }
  const counted = costs.slice(warmUpKeys);
  return {
    page: path,
    cpu: summarize(counted.map(({ cpu }) => cpu)),
    busy: summarize(counted.map(({ busy }) => busy)),
    load: [before, loadavg()[0]],
  };
}

export const latencyHistorySize = 30;

/**
 * What the score says to a person with no verse typed: it has read the history, and found none. The release before the
 * coach says how many verses the score waits for, and is still measured as the base.
 */
export const noScoreYet = /25 verses|Type a verse in Read/;

/** Start only in a new browser context. Use the page's own database and never overwrite a record. */
async function seedKeyboardHistory(page: Page, text: string): Promise<number> {
  await page.until(
    `${noScoreYet}.test(document.querySelector('[data-gt="score"]')?.textContent)`,
  );
  const typist = makeTypist({ seed: 171, wpm: 42, missRate: 0.04 });
  const ref = { pack: "bsb", book: "john", chapter: 1, verse: 1 };
  const rows = Array.from({ length: latencyHistorySize }, (_, i) =>
    typist.verse(ref, text, (i + 1) * 60_000),
  );
  const stored = rows.map((row) => ({
    ...compactVerse(row),
    owner: 0,
    sent: false,
  }));
  await page.evaluate(`new Promise((resolve, reject) => {
    const open = indexedDB.open(${JSON.stringify(keysDbName)});
    open.onupgradeneeded = () => open.transaction.abort();
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(${JSON.stringify(keysStoreName)}, "readwrite");
      const store = tx.objectStore(${JSON.stringify(keysStoreName)});
      const count = store.count();
      count.onsuccess = () => {
        if (count.result) return tx.abort();
        for (const row of ${JSON.stringify(stored)}) store.add(row);
      };
      tx.oncomplete = () => resolve(true);
      tx.onabort = () => reject(new Error("Cannot seed a fresh Read history"));
      db.close();
    };
  })`);
  return score(rows).score!;
}

const readMark = `document.querySelector('[data-gt="read-mark"]')`;
const accuracySwitch = `[...(${readMark}?.querySelectorAll("button") ?? [])].find((e) => e.textContent.trim() === "Accuracy")`;

/** The chosen mark is inside the window, with nothing over it, and each finished verse says whether it met the mark. */
export const markInView = `(() => {
  const mark = ${readMark};
  if (mark == null || !/\\d/.test(mark.textContent)) return false;
  const { top, bottom, left, right } = mark.getBoundingClientRect();
  const over = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
  const typed = document.querySelectorAll('[data-gt-verse][data-gt-state="typed"]').length;
  return top >= 0 && bottom <= innerHeight && mark.contains(over) &&
    typed > 0 && document.querySelectorAll('[data-gt="mark-met"]').length === typed;
})()`;

/**
 * Both builds first visit the same chapter. Only the capture build has a record to seed. With `withMark` the person has
 * chosen to type for accuracy (ISC-207), which a build from before the coach cannot offer.
 */
export async function measureWithHistory(
  page: Page,
  origin: string,
  path: (typeof pages)[number],
  withHistory: boolean,
  withMark = false,
): Promise<Run & { scoreBefore?: number; scoreAfter?: number }> {
  const chapter = "/read/john/1";
  await page.goTo(new URL(chapter, origin).href);
  const text = keysFor(await page.until<string>(currentText)).join("");
  const initial = withHistory
    ? await seedKeyboardHistory(page, text)
    : undefined;
  if (withMark) {
    await page.goTo(new URL(chapter, origin).href);
    await page.click(accuracySwitch);
    await page.until(`/\\d/.test(${readMark}.textContent)`);
  }
  const scoreBefore = path === chapter ? initial : undefined;
  const run = await measure(page, origin, path, scoreBefore);
  if (withMark && !(await page.evaluate<boolean>(markInView))) {
    throw new Error("The mark was not in view while the keys were typed");
  }
  if (scoreBefore == null) return run;
  const scoreAfter = await page.until<number>(
    `${displayedScore} !== ${scoreBefore} && ${displayedScore}`,
  );
  return { ...run, scoreBefore, scoreAfter };
}

const machine = `${cpus()[0].model}, ${cpus().length} cores`;

/** What this run's numbers will depend on. */
export async function benchOf(chrome: string): Promise<Bench> {
  const browser = await Browser.launch(chrome);
  await browser.close();
  return { browser: browser.version, machine };
}

export async function measureAll(
  chrome: string,
  origin: string,
  onRun: (run: Run) => void = () => {},
): Promise<Report> {
  const runs: Run[] = [];
  let version = "";
  for (let i = 0; i < runsPerPage; i++) {
    for (const path of pages) {
      const browser = await Browser.launch(chrome); // A cold browser for every run.
      try {
        version = browser.version;
        const page = await browser.newPage({ width: 1440, height: 900 });
        const run = await measure(page, origin, path).finally(() =>
          page.close(),
        );
        runs.push(run);
        onRun(run);
      } finally {
        await browser.close();
      }
    }
  }
  return {
    date: new Date().toISOString(),
    browser: version,
    machine,
    runs,
  };
}

export type Verdict = {
  readonly page: string;
  readonly number: "median" | "p95";
  readonly limit: number;
  readonly slowest: number;
  readonly pass: boolean;
};

/**
 * Measures, saves the numbers when there is a file to save them in, and compares them with earlier ones when there is a
 * file that holds some. The earlier ones are read first: both may be the same file. They are refused, and nothing is
 * measured or saved, when they are no report at all or were taken on another bench.
 */
export async function saveAndCompare(
  files: { readonly save?: string; readonly compare?: string },
  bench: () => Promise<Bench>,
  measure: () => Promise<Report>,
): Promise<Verdict[]> {
  let baseline: Report | null = null;
  if (files.compare != null) {
    baseline = asReport(JSON.parse(await readFile(files.compare, "utf8")));
    sameBench(baseline, await bench());
  }
  const report = await measure();
  const verdicts = baseline != null ? compare(baseline, report) : [];
  if (files.save != null) {
    await writeFile(files.save, JSON.stringify(report, null, 2) + "\n");
  }
  return verdicts;
}

/**
 * The value, if every run in it has the numbers a comparison needs, and every page has a run. Learn was at `/` in the
 * reports of before it had an address.
 */
function asReport(value: any): Report {
  if (Array.isArray(value?.runs)) {
    value = {
      ...value,
      runs: value.runs.map((run: any) =>
        run?.page === "/" ? { ...run, page: "/learn" } : run,
      ),
    };
  }
  const isTime = (ms: unknown) => Number.isFinite(ms) && (ms as number) > 0;
  const isRun = (run: any) =>
    typeof run?.page === "string" &&
    isTime(run.cpu?.median) &&
    isTime(run.cpu?.p95);
  const runs: any[] = Array.isArray(value?.runs) ? value.runs : [];
  const isGood =
    runs.every(isRun) &&
    pages.every((page) => runs.some((run) => run.page === page));
  if (!isGood) {
    throw new Error("The baseline is not a report of this script");
  }
  return value;
}

function sameBench(baseline: Bench, now: Bench): void {
  for (const what of ["browser", "machine"] as const) {
    if (baseline[what] !== now[what]) {
      throw new Error(
        `These numbers cannot be compared: the baseline's ${what} is ${baseline[what]}, this one is ${now[what]}`,
      );
    }
  }
}

/** Every run of every page must stay within the slowest baseline run plus ten percent, median and 95th percentile. */
export function compare(baseline: Report, report: Report): Verdict[] {
  sameBench(baseline, report);
  return pages.flatMap((page) => comparePage(baseline.runs, report.runs, page));
}

export function comparePage(
  before: readonly Run[],
  after: readonly Run[],
  page: string,
): Verdict[] {
  const slowest = (runs: readonly Run[], key: "median" | "p95") => {
    const values = runs
      .filter((run) => run.page === page)
      .map(({ cpu }) => cpu[key]);
    if (values.length === 0) {
      throw new Error(`No run of ${page}`);
    }
    return Math.max(...values);
  };
  return (["median", "p95"] as const).map((number): Verdict => {
    const limit = slowest(before, number) * allowance;
    const now = slowest(after, number);
    return { page, number, limit, slowest: now, pass: now <= limit };
  });
}

/** A run of a paired report: base and head take turns, so that both have the same machine under them. */
export type PairedRun = Run & {
  readonly width: number;
  readonly pair: number;
  readonly head: boolean;
};

export const pairsPerWidth = 5;

/**
 * Measures the release before and this build in turns, at each width, a cold browser for every run. The head is typed
 * with the mark in view. The base's Learn is in the report too, because a report has every page.
 */
export async function measurePairs(
  chrome: string,
  { base, head }: { readonly base: string; readonly head: string },
  widths: readonly number[],
  onRun: (run: PairedRun) => void = () => {},
): Promise<Report & { readonly runs: readonly PairedRun[] }> {
  const runs: PairedRun[] = [];
  let browserVersion = "";
  const measured = async (
    path: (typeof pages)[number],
    of: Pick<PairedRun, "width" | "pair" | "head">,
  ) => {
    const { width, head: isHead } = of;
    const browser = await Browser.launch(chrome);
    try {
      browserVersion = browser.version;
      const page = await browser.newPage({ width, height: heightOf(width) });
      const run = await measureWithHistory(
        page,
        isHead ? head : base,
        path,
        true,
        isHead,
      );
      runs.push({ ...run, ...of });
      onRun(runs.at(-1)!);
    } finally {
      await browser.close();
    }
  };
  for (const width of widths) {
    for (let pair = 1; pair <= pairsPerWidth; pair++) {
      for (const isHead of [false, true]) {
        await measured("/read/john/1", { width, pair, head: isHead });
      }
    }
  }
  await measured("/learn", { width: widths[0], pair: 1, head: false });
  const date = new Date().toISOString();
  return { date, browser: browserVersion, machine, runs };
}

/** As the flows' windows are. */
const heightOf = (width: number) => (width < 640 ? 844 : 900);

/** The slowest head run of each width against the slowest base run of that width plus ten percent. */
export function comparePairs(
  runs: readonly PairedRun[],
): (Verdict & { readonly width: number })[] {
  const path = "/read/john/1";
  return [...new Set(runs.map(({ width }) => width))].flatMap((width) => {
    const own = runs.filter((run) => run.width === width);
    return comparePage(
      own.filter(({ head }) => !head),
      own.filter(({ head }) => head),
      path,
    ).map((verdict) => ({ ...verdict, width }));
  });
}

/** The runs of one page that a page of this width is compared with: a paired report has some for each width. */
export function runsFor(
  runs: readonly Run[],
  path: string,
  width: number,
): Run[] {
  return runs.filter(
    (run) => run.page === path && (!("width" in run) || run.width === width),
  );
}

/** ISC-171 uses the same trace, clocks, sample and limits as the full ISC-89 benchmark. */
export async function checkReadLatency(
  page: Page,
  origin: string,
  file: string,
  { withMark = false }: { readonly withMark?: boolean } = {},
): Promise<void> {
  const path = "/read/john/1";
  const before = asReport(
    JSON.parse(
      await readFile(file, "utf8").catch(() => {
        throw new Error(
          `No baseline at ${file}. Make one on this machine with typing-pairs.ts (docs/TYPING-SPEED.md) and name it in GUTENTYPE_TYPING_BASELINE`,
        );
      }),
    ),
  );
  const { product } = await page.connection.call("Browser.getVersion");
  sameBench(before, { browser: product, machine });
  const width = await page.evaluate<number>("innerWidth");
  const traces = runsFor(before.runs, path, width);
  if (traces.some(({ cpu }) => cpu.keys !== countedKeys))
    throw new Error("Incomplete Read trace");
  let runs = traces;
  if (traces.some((run) => "pair" in run || "head" in run)) {
    // A paired report keeps both builds. Only the control half sets limits.
    if (
      traces.length < 10 ||
      traces.length % 2 !== 0 ||
      !traces.every(
        (run, i) =>
          "pair" in run &&
          run.pair === Math.floor(i / 2) + 1 &&
          "head" in run &&
          run.head === (i % 2 === 1),
      )
    )
      throw new Error("Expected at least five complete base/head pairs");
    runs = traces.filter((_, i) => i % 2 === 0);
  } else if (runs.length !== runsPerPage) {
    throw new Error("Expected three full Read runs in the baseline");
  }
  const now = await measureWithHistory(page, origin, path, true, withMark);
  const results = comparePage(runs, [now], path);
  const summary = results
    .map(
      ({ number, slowest, limit }) =>
        `${number} ${slowest} ms (limit ${limit.toFixed(4)} ms)`,
    )
    .join(", ");
  console.log(
    `Read at ${width}, ${now.cpu.keys} keys${withMark ? " with the mark in view" : ""}, score ${now.scoreBefore} to ${now.scoreAfter}: ${summary}`,
  );
  if (results.some((result) => !result.pass)) throw new Error(summary);
}
