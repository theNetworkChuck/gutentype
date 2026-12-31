import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Attr, TextInput, textInputSettings } from "@keybr/textinput";
import {
  deepEqual,
  equal,
  isFalse,
  isTrue,
  rejects,
  throws,
} from "rich-assert";
import { usKey } from "./browser.ts";
import {
  type Bench,
  compare,
  comparePairs,
  keyCosts,
  keysFor,
  noScoreYet,
  pages,
  type PairedRun,
  percentile,
  type Report,
  runsFor,
  saveAndCompare,
  summarize,
  type TraceEvent,
  typeTexts,
} from "./typing-speed.ts";

const event = (
  name: string,
  ts: number,
  dur: number,
  type?: string,
): TraceEvent => ({
  name,
  ph: "X",
  pid: 1,
  tid: 1,
  ts,
  dur,
  // This thread had the core half of the time.
  tts: ts / 2,
  tdur: dur / 2,
  args: type != null ? { data: { type } } : {},
});

const key = (ts: number): TraceEvent[] => [
  event("RunTask", ts - 100, 1100),
  event("EventDispatch", ts, 300, "keydown"),
  event("EventDispatch", ts + 400, 500, "input"),
  event("RunTask", ts + 2000, 200),
  event("RunTask", ts + 2050, 100), // Nested: counted once.
  event("RunTask", ts + 9000, 600),
  event("Commit", ts + 9400, 100),
  event("RunTask", ts + 25_000, 600), // An animation frame after the commit: not counted.
  event("Commit", ts + 25_400, 100),
];

test("a key costs the main thread's work up to its first commit", () => {
  const costs = keyCosts([...key(10_000), ...key(200_000)]);
  // 1.0 ms after the keydown, then 0.2 ms, then 0.5 ms up to the end of the commit.
  deepEqual(costs, [
    { cpu: 0.85, busy: 1.7 },
    { cpu: 0.85, busy: 1.7 },
  ]);
});

test("a commit before the key was typed does not count", () => {
  const trace = key(10_000);
  trace.push(event("Commit", 10_350, 10));
  equal(keyCosts(trace)[0].busy, 1.7);
});

test("work on other threads does not count", () => {
  const other = key(10_000).map((e) => ({ ...e, tid: 2 }));
  const [first] = keyCosts([...key(9990), ...other]);
  equal(first.busy, 1.7);
});

test("a trace that missed a key is refused", () => {
  throws(() => keyCosts([]), /no keydown/);
  throws(
    () => keyCosts(key(10_000).filter(({ name }) => name !== "Commit")),
    /Key 1 was never committed/,
  );
  throws(
    () => keyCosts([event("EventDispatch", 1, 1, "keydown")]),
    /Key 1 typed nothing/,
  );
});

test("median and 95th percentile", () => {
  const values = Array.from({ length: 200 }, (_, i) => 200 - i);
  deepEqual(summarize(values), { keys: 200, median: 100, p95: 190 });
  equal(percentile([7], 0.95), 7);
  throws(() => percentile([], 0.5));
});

test("the keys for a line of text", () => {
  deepEqual(keysFor("“I’ma—b”"), [...'"I\'m a-b"']);
});

test("the keys of a US keyboard", () => {
  deepEqual(usKey("a"), { code: "KeyA", keyCode: 65, shift: false });
  deepEqual(usKey("A"), { code: "KeyA", keyCode: 65, shift: true });
  deepEqual(usKey("7"), { code: "Digit7", keyCode: 55, shift: false });
  deepEqual(usKey("("), { code: "Digit9", keyCode: 57, shift: true });
  deepEqual(usKey('"'), { code: "Quote", keyCode: 222, shift: true });
  throws(() => usKey("é"));
});

test("ten percent slower than the slowest baseline run still passes", () => {
  const report = (...medians: number[]): Report => ({
    date: "",
    browser: "",
    machine: "",
    runs: medians.flatMap((median) =>
      ["/learn", "/read/john/1"].map((page) => {
        const summary = { keys: 200, median, p95: median * 2 };
        return { page, cpu: summary, busy: summary, load: [0, 0] };
      }),
    ),
  });
  const baseline = report(1, 2, 1.5);
  const passes = (after: Report) =>
    compare(baseline, after).map(({ pass }) => pass);
  isTrue(passes(report(2.2, 1, 1)).every(Boolean));
  isFalse(passes(report(2.21, 1, 1)).some(Boolean));
  equal(passes(report(1)).length, 4);
});

test("a run is compared with what the file held before it, not with itself", async () => {
  const folder = await mkdtemp(join(tmpdir(), "typing-speed-"));
  try {
    const file = join(folder, "report.json");
    const report = (median: number): Report => {
      const summary = { keys: 200, median, p95: median };
      return {
        date: "",
        browser: "",
        machine: "",
        runs: ["/learn", "/read/john/1"].map((page) => ({
          page,
          cpu: summary,
          busy: summary,
          load: [0, 0],
        })),
      };
    };
    await writeFile(file, JSON.stringify(report(1)));
    const verdicts = await saveAndCompare(
      { save: file, compare: join(folder, ".", "report.json") },
      async () => ({ browser: "", machine: "" }),
      async () => report(2),
    );
    isFalse(verdicts.some(({ pass }) => pass));
    deepEqual(JSON.parse(await readFile(file, "utf8")), report(2));
  } finally {
    await rm(folder, { recursive: true });
  }
});

test("a report from when Learn was the front page still holds Learn to its numbers", async () => {
  const folder = await mkdtemp(join(tmpdir(), "typing-speed-"));
  try {
    const compare = join(folder, "before.json");
    const bench = { browser: "", machine: "" };
    const report = (learn: string, median: number): Report => ({
      ...bench,
      date: "",
      runs: [learn, "/read/john/1"].map((page) => {
        const summary = { keys: 200, median, p95: median };
        return { page, cpu: summary, busy: summary, load: [0, 0] };
      }),
    });
    await writeFile(compare, JSON.stringify(report("/", 1)));
    const verdicts = (now: number) =>
      saveAndCompare(
        { compare },
        async () => bench,
        async () => report("/learn", now),
      );
    deepEqual(
      (await verdicts(1.1)).map(({ page, pass }) => [page, pass]),
      [
        ["/learn", true],
        ["/learn", true],
        ["/read/john/1", true],
        ["/read/john/1", true],
      ],
    );
    isFalse((await verdicts(1.2)).some(({ pass }) => pass));
  } finally {
    await rm(folder, { recursive: true });
  }
});

test("nothing is measured or saved when there is nothing to compare with", async () => {
  const folder = await mkdtemp(join(tmpdir(), "typing-speed-"));
  try {
    const file = join(folder, "report.json");
    let measured = false;
    await rejects(
      () =>
        saveAndCompare(
          { save: file, compare: file },
          async () => ({ browser: "", machine: "" }),
          async () => {
            measured = true;
            return { date: "", browser: "", machine: "", runs: [] };
          },
        ),
      /ENOENT/,
    );
    isFalse(measured);
    deepEqual(await readdir(folder), []);
  } finally {
    await rm(folder, { recursive: true });
  }
});

test("numbers from another Chrome or another machine are not compared", async () => {
  const summary = { keys: 200, median: 1, p95: 1 };
  const here = { browser: "Chrome/159.0.8154.59", machine: "a, 8 cores" };
  const report = (bench: Bench): Report => ({
    ...bench,
    date: "",
    runs: pages.map((page) => ({
      page,
      cpu: summary,
      busy: summary,
      load: [0, 0],
    })),
  });
  equal(compare(report(here), report(here)).length, 4);

  const folder = await mkdtemp(join(tmpdir(), "typing-speed-"));
  try {
    const file = join(folder, "report.json");
    for (const other of [
      { ...here, browser: "Chrome/159.0.8154.60" },
      { ...here, machine: "a, 10 cores" },
    ]) {
      const refused = /These numbers cannot be compared: the baseline's/;
      throws(() => compare(report(other), report(here)), refused);

      // Found out before the minutes of measuring, or after them: the file is left as it was.
      await writeFile(file, JSON.stringify(report(other)));
      const files = { save: file, compare: file };
      let measured = false;
      const measure = async () => {
        measured = true;
        return report(here);
      };
      await rejects(
        () => saveAndCompare(files, async () => here, measure),
        refused,
      );
      isFalse(measured);
      await rejects(
        () => saveAndCompare(files, async () => other, measure),
        refused,
      );
      isTrue(measured);
      deepEqual(JSON.parse(await readFile(file, "utf8")), report(other));
    }
  } finally {
    await rm(folder, { recursive: true });
  }
});

test("each width of a paired report is judged by its own base", () => {
  const run = (width: number, head: boolean, ms: number): PairedRun => ({
    page: "/read/john/1",
    cpu: { keys: 200, median: ms, p95: ms },
    busy: { keys: 200, median: ms, p95: ms },
    load: [0, 0],
    width,
    pair: 1,
    head,
  });
  const learn = { ...run(1440, false, 9), page: "/learn" };
  // As slow at 390 as the base is at 1440, which is no excuse there.
  const slow = [
    run(1440, false, 2),
    run(1440, true, 2.1),
    run(390, false, 1),
    run(390, true, 2),
    learn,
  ];
  deepEqual(
    comparePairs(slow).map(({ width, number, pass }) => [width, number, pass]),
    [
      [1440, "median", true],
      [1440, "p95", true],
      [390, "median", false],
      [390, "p95", false],
    ],
  );
  deepEqual(runsFor(slow, "/read/john/1", 390), [slow[2], slow[3]]);
  // A report without widths was taken at one, and serves both.
  const { width: _, ...old } = slow[0];
  deepEqual(runsFor([old], "/read/john/1", 390), [old]);
});

test("the wait before a history is seeded knows the words of both releases", () => {
  isTrue(noScoreYet.test("Your score starts after 25 verses"));
  isTrue(noScoreYet.test("Type a verse in Read on a keyboard."));
  isFalse(noScoreYet.test("Reading your verses."));
  isFalse(noScoreYet.test("842 Gutentype score"));
});

test("what is not a report is nothing to compare with", async () => {
  const folder = await mkdtemp(join(tmpdir(), "typing-speed-"));
  try {
    const file = join(folder, "report.json");
    const run = (page: string, cpu: unknown) => ({ page, cpu });
    const good = { median: 1, p95: 2 };
    const bench = { browser: "", machine: "" };
    for (const value of [
      null,
      0,
      "report",
      [],
      {},
      bench,
      { ...bench, runs: null },
      { ...bench, runs: [] },
      { ...bench, runs: [null] },
      { ...bench, runs: [run("/learn", good)] },
      ...[null, 1, {}, run("/other", null)].map((other) => ({
        ...bench,
        runs: [...pages.map((page) => run(page, good)), other],
      })),
      { ...bench, runs: pages.map((page) => run(page, null)) },
      { ...bench, runs: pages.map((page) => run(page, { median: 1 })) },
      {
        ...bench,
        runs: pages.map((page) => run(page, { median: 1, p95: "2" })),
      },
      { ...bench, runs: pages.map((page) => run(page, { median: 0, p95: 0 })) },
    ]) {
      const text = JSON.stringify(value);
      await writeFile(file, text);
      let measured = false;
      await rejects(
        () =>
          saveAndCompare(
            { save: file, compare: file },
            async () => bench,
            async () => {
              measured = true;
              return { ...bench, date: "", runs: [] };
            },
          ),
        /The baseline is not a report/,
        text,
      );
      isFalse(measured);
      equal(await readFile(file, "utf8"), text);
    }
  } finally {
    await rm(folder, { recursive: true });
  }
});

test("a key taken for a wrong one is seen, whenever it was", async () => {
  const texts = ["ab cdef", "ghijkl", "mnopqrst", "uvwxyz"];
  const colors = new Map([
    [Attr.Hit, "--textinput--hit__color"],
    [Attr.Miss, "--textinput--miss__color"],
  ]);
  /** Keybr's own text input on a page: the n-th key reaches it as another one, and a finished text gives way to the next. */
  const typing = async (wrong: number, instead: string, count: number) => {
    const root = document.body.appendChild(document.createElement("div"));
    const box = root.appendChild(document.createElement("textarea"));
    const line = root.appendChild(document.createElement("div"));
    line.dir = "ltr";
    let text = 0;
    let input = new TextInput(texts[text], textInputSettings);
    const draw = () => {
      line.replaceChildren(
        ...input.chars.map(({ codePoint, attrs }) => {
          const span = document.createElement("span");
          span.textContent = String.fromCodePoint(codePoint);
          const color = colors.get(attrs) ?? "--textinput__color";
          span.setAttribute("style", `color: var(${color})`);
          return span;
        }),
      );
    };
    draw();
    // The same expressions the browser is asked, on the document of this test.
    const evaluate = async (expression: string) =>
      new Function(`return ${expression}`)();
    let typed = "";
    try {
      await typeTexts(
        {
          until: async (expression) => {
            const value = await evaluate(expression);
            if (!value) {
              throw new Error("Not true");
            }
            return value;
          },
          evaluate,
          press: async (key) => {
            typed += key;
            const data = typed.length === wrong ? instead : key;
            box.dispatchEvent(new InputEvent("input", { data, bubbles: true }));
            input.onInput({
              timeStamp: typed.length,
              inputType: "appendChar",
              codePoint: data.codePointAt(0)!,
              timeToType: 1,
            });
            if (input.completed) {
              text += 1;
              input = new TextInput(texts[text], textInputSettings);
            }
            draw();
          },
        },
        count,
        0,
      );
    } finally {
      root.remove();
    }
    return typed;
  };
  equal(await typing(0, "", 17), "ab cdefghijklmnop");
  equal(await typing(0, "", 13), "ab cdefghijkl");
  for (const count of [13, 17]) {
    for (const instead of ["#", " "]) {
      for (let wrong = 1; wrong <= count; wrong++) {
        if (wrong === 3 && instead === " ") {
          continue; // The third key is a space.
        }
        await rejects(
          () => typing(wrong, instead, count),
          /typed a wrong key/,
          `key ${wrong} of ${count} as "${instead}"`,
        );
      }
    }
  }
});
