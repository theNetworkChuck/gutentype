import { Pack } from "@gutentype/content";
import { type Visit } from "./flows.ts";
import { type ReadRow } from "./seed.ts";

/*
 * What a coach screen must show, as expressions that run in the page. Each gives the list of what is missing, so that a
 * flow that fails says which part of its criterion is not there. An empty list is a pass.
 */

/** Waits until nothing is missing, and says what still is when the time is up. */
export async function lacksNothing(
  visit: Visit,
  what: string,
  missing: string,
): Promise<void> {
  try {
    await visit.page.until(`(${missing}).length === 0`, 8000);
  } catch {
    const left = await visit.page.evaluate<string[]>(missing);
    if (left.length > 0) {
      throw new Error(`Not so: ${what}. Missing: ${left.join("; ")}`);
    }
  }
}

/**
 * Functions of the page, for the expressions below. `shapeOf` finds what an element draws beside its words: a symbol, or
 * a box without text that is painted, such as the dash of "same as usual". `said` is true for a word and a shape
 * together, so a colour alone, a word alone or a shape alone is not enough.
 */
const helpers = `
  // The text a person sees: for an element that is not drawn at all, innerText would give what it holds.
  const flat = (e) => (e == null || e.getClientRects().length === 0 ? "" : e.innerText).replace(/\\s+/g, " ").trim();
  const isDrawn = (e) => {
    const { width, height } = e.getBoundingClientRect();
    const { visibility, opacity } = getComputedStyle(e);
    return width > 0 && height > 0 && visibility === "visible" && Number(opacity) > 0;
  };
  const isPainted = (e) => {
    const { backgroundColor, backgroundImage, borderTopWidth } = getComputedStyle(e);
    return !/^(transparent|rgba\\(.*, 0\\))$/.test(backgroundColor) || backgroundImage !== "none" || parseFloat(borderTopWidth) > 0;
  };
  const shapeOf = (e) => [...(e?.querySelectorAll("*") ?? [])].find((part) =>
    part.textContent.trim() === "" && isDrawn(part) &&
    (part.matches("svg, .gt-sym, [data-sym]") || (part.closest("svg") == null && isPainted(part)))) ?? null;
  const said = (e) => e != null && /[a-z]{2,}/i.test(flat(e)) && shapeOf(e) != null;
`;

const list = (body: string) => `(() => {
  ${helpers}
  const missing = [];
  const need = (name, ok) => { if (!ok) missing.push(name); };
  ${body}
  return missing;
})()`;

/**
 * ISC-193: a chapter typed with a larger share of keys missed than usual. Its sentence and the reason the score moved
 * compare verses of different length by that share, so both say so, and cannot be read as a count.
 */
export const moreMissesLacks = list(`
  for (const [what, gt] of [["the sentence against his usual", "result-sentence"], ["why the score moved", "score-moved"]]) {
    const text = flat(document.querySelector('[data-gt="chapter-result"] [data-gt="' + gt + '"]'));
    need("more misses for their length in " + what + " (" + text + ")", /with more misses for (their|its) length/i.test(text));
  }
`);

/** ISC-193. `verses` is how many verses the chapter has, every one of them typed on a keyboard. */
export const chapterResultLacks = (
  name: string,
  verses: number,
  scorePath: string,
): string =>
  list(`
  const result = document.querySelector('[data-gt="chapter-result"]');
  if (result == null) return ["the chapter's result"];
  const part = (gt) => result.querySelector('[data-gt="' + gt + '"]');
  const rows = [...document.querySelectorAll("[data-gt-verse]")];
  need("the heading", flat(result.querySelector("h2")).toLowerCase() === ${JSON.stringify(`${name} is done.`.toLowerCase())});
  need("the result above the verses", rows.length > 0 &&
    result.getBoundingClientRect().bottom <= rows[0].getBoundingClientRect().top + 1);
  const sentence = flat(part("result-sentence"));
  need("one sentence against his usual", /usual/i.test(sentence));
  need("the missed keys in total", /(\\d+|no) missed keys?/i.test(sentence));

  const stat = (title) => [...result.querySelectorAll("h3")].find((e) => title.test(flat(e)))?.parentElement;
  const speed = stat(/^words a minute$/i);
  const right = stat(/^keys right$/i);
  need("words a minute", /\\d+\\.\\d/.test(flat(speed)));
  need("keys right", /\\d+\\.\\d%/.test(flat(right)));
  for (const [title, e] of [["words a minute", speed], ["keys right", right]]) {
    need("the usual " + title, /usual is \\d/i.test(flat(e)));
    need("a word and a shape for " + title, said(e?.querySelector("[data-way]")));
  }

  const plot = part("verse-bars");
  const bars = [...(plot?.querySelectorAll("[data-verse]") ?? [])];
  need("a bar for each of the ${verses} verses (" + bars.length + ")", bars.length === ${verses} &&
    bars.every((bar) => [...bar.children].some((e) => e.textContent === "" && isDrawn(e) && isPainted(e))));
  need("his usual speed drawn across the bars", part("usual-line") != null && bars.length > 0 &&
    part("usual-line").getBoundingClientRect().width >=
      0.9 * (bars.at(-1).getBoundingClientRect().right - bars[0].getBoundingClientRect().left));
  need("the line named in words", /usual speed/i.test(flat(plot)));
  const worst = bars.filter((bar) => bar.dataset.worst != null);
  need("the verses with the most misses marked and numbered", worst.length > 0 &&
    worst.every((bar) => /^\\d+$/.test(flat(bar.querySelector("b"))) &&
      flat(part("most-misses")).includes(${JSON.stringify(`${name}:`)} + bar.dataset.verse)));

  const moved = part("score-moved");
  need("what the score did", /score.*\\d/i.test(flat(moved)) && said(moved?.querySelector("[data-way]")));
  need("why the score moved", /verses? (was|were)/i.test(flat(moved)));
  need("the link to the score", moved?.querySelector('a[href=${JSON.stringify(scorePath)}]') != null);

  const words = [...(part("costly-words")?.querySelectorAll("li") ?? [])];
  need("the words that cost most", words.length > 0);
  need("each word in its phrase with its misses, its seconds and its verse", words.every((word) => {
    const marked = flat(word.querySelector("mark"));
    return marked !== "" && flat(word.querySelector("p")).length > marked.length && /miss/i.test(flat(word)) &&
      /\\d+(\\.\\d+)? seconds?/i.test(flat(word)) && flat(word).includes(${JSON.stringify(`${name}:`)});
  }));
  need("a button to drill them", part("drill-words") != null);

  // One speed for the chapter: the mean of the verses under it, and no other anywhere outside the result.
  const each = rows.map((row) => Number(/(\\d+\\.\\d) a minute/i.exec(flat(row))?.[1]));
  const mean = each.reduce((sum, value) => sum + value, 0) / each.length;
  need("the speed is that of its verses", Math.abs(mean - Number(/\\d+\\.\\d/.exec(flat(speed))?.[0])) <= 0.11);
  const rest = document.body.cloneNode(true);
  // The card of a finished book says the book's speed, in whole numbers: \`bookCardAgrees\`.
  for (const e of rest.querySelectorAll('[data-gt="chapter-result"], [data-gt="share-card"], [data-gt-verse], script, style')) e.remove();
  need("one speed for the chapter", !/\\d\\s*(words a minute|a minute|wpm)/i.test(rest.textContent));
`);

/** A book of one chapter: its card, under the result, says the chapter's own speed as a whole number. */
export const bookCardAgrees = `(() => {
  const words = document.querySelector('[data-gt="share-words"]');
  const result = document.querySelector('[data-gt="chapter-result"]');
  const card = Number(/(\\d+) wpm/i.exec(words?.textContent)?.[1]);
  const shown = [...(result?.querySelectorAll("h3") ?? [])].find((e) => /^words a minute$/i.test(e.textContent.trim()));
  const speed = Number(/\\d+\\.\\d/.exec(shown?.parentElement.innerText)?.[0]);
  return Math.abs(card - speed) <= 0.55;
})()`;

/** After the last verse the page goes to the result; the browser once put the scroll back to the end of the chapter. */
export const resultInView = `(() => {
  const top = document.querySelector('[data-gt="chapter-result"]')?.getBoundingClientRect().top;
  return top != null && top >= -1 && top < innerHeight / 2;
})()`;

/** `Nov 3`, and `Nov 3, 2025` where that was not this year, as the pages say a day. */
const dayOf = (ts: number, now: number): string =>
  new Date(ts).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(new Date(ts).getFullYear() !== new Date(now).getFullYear() && {
      year: "numeric",
    }),
  });

const wpm = (speed: number) => (speed / 5).toFixed(1);
const meanSpeed = (rows: readonly ReadRow[]) =>
  rows.reduce((sum, { speed }) => sum + speed, 0) / rows.length;

export type BestTruth = {
  readonly name: string;
  readonly value: string;
  readonly date: string;
};

/**
 * The five bests of a seeded history, worked out from its rows alone and not by the engine. The rows are in the order
 * typed, each verse once.
 */
export function bestsTruth(
  read: readonly ReadRow[],
  now: number,
): readonly BestTruth[] {
  const fastest = (name: string, runs: readonly (readonly ReadRow[])[]) => {
    const best = runs.reduce((a, b) => (meanSpeed(b) > meanSpeed(a) ? b : a));
    return {
      name,
      value: wpm(meanSpeed(best)),
      date: dayOf(best.at(-1)!.ts, now),
    };
  };
  const inARow = (size: number) =>
    read.slice(size - 1).map((_, i) => read.slice(i, i + size));
  const chapters = [
    ...Map.groupBy(read, (r) => `${r.pack}/${r.book}/${r.chapter}`).values(),
  ].filter(([{ pack: id, book, chapter }, ...others]) => {
    const pack = Pack.ALL.get(id);
    const verses = pack.book(book)!.chapters[chapter - 1];
    const omitted = Array.from({ length: verses }, (_, i) =>
      pack.isOmitted(book, chapter, i + 1),
    ).filter(Boolean).length;
    return others.length + 1 === verses - omitted;
  });
  let run = 0;
  let longest = 0;
  let last = read[0];
  for (const row of read) {
    run = row.accuracy === 1 ? run + 1 : 0;
    if (run > longest) {
      longest = run;
      last = row;
    }
  }
  const clean = read.filter(({ accuracy }) => accuracy === 1).length;
  return [
    fastest("Fastest verse", inARow(1)),
    fastest("Fastest 10 in a row", inARow(10)),
    fastest("Fastest 100 in a row", inARow(100)),
    fastest("Fastest chapter", chapters),
    {
      name: "Verses with no miss",
      value: `${clean} of ${read.length}, best run ${longest}`,
      date: dayOf(last.ts, now),
    },
  ];
}

/** ISC-186: the open row "How you're improving", for a history of `count` verses. */
export const chartLacks = (
  count: number,
  bests: readonly BestTruth[],
): string =>
  list(`
  const row = document.querySelector('details[data-row="chart"]');
  if (row?.open !== true) return ["the open row"];
  for (const kind of ["speed", "accuracy"]) {
    const plot = row.querySelector('[data-plot="' + kind + '"]');
    // All dots are one path: each starts with an M. A verse under the scale has an arrow at the floor in place of a dot.
    const starts = (part) => (plot?.querySelector(part)?.getAttribute("d")?.match(/M/g) ?? []).length;
    const [dots, off] = [starts("[data-dots]"), starts("[data-off]")];
    need(kind + ": a point for each of ${count} verses (" + dots + " and " + off + " off the chart)", dots + off === ${count});
    const said = [...row.querySelectorAll('[data-gt="off-chart"]')].filter((e) => e.closest("div") === plot?.parentElement);
    need(kind + ": the verses off the chart said in words", off === 0 ? said.length === 0 :
      said.length === 1 && new RegExp("^" + off + " verses? .*off the chart").test(flat(said[0])));
    const [ten, hundred] = [10, 100].map((n) => plot?.querySelector('[data-line="' + n + '"]'));
    need(kind + ": both lines", ten != null && hundred != null);
    const look = (e) => { const s = getComputedStyle(e); return s.strokeWidth + " " + s.strokeDasharray; };
    need(kind + ": the two lines drawn differently, not by colour alone", ten != null && hundred != null && look(ten) !== look(hundred));
    const names = flat(plot?.previousElementSibling);
    need(kind + ": both lines named in words", /last 10\\b/i.test(names) && /last 100\\b/i.test(names));
  }
  need("a mark at each new best", row.querySelectorAll('[data-plot="speed"] [data-best]').length > 0 && /new best/i.test(flat(row)));
  need("the days along the bottom", row.querySelectorAll('[data-plot="accuracy"] [data-day]').length > 1);
  const shown = [...row.querySelectorAll('[data-gt="bests"] > div')];
  for (const { name, value, date } of ${JSON.stringify(bests)}) {
    const text = flat(shown.find((e) => flat(e.querySelector("dt")).toLowerCase() === name.toLowerCase())?.querySelector("dd"));
    need(name + ": " + value + " on " + date + ' (the page says "' + text + '")', text.startsWith(value) && text.endsWith(date));
  }
`);

const chartReadout = `document.querySelector('[data-gt="history-at"]')`;

/** The verse, its date and its numbers under the chart, and the reading line at that verse in both plots. */
export const chartReads = (
  { book, chapter, verse, speed, accuracy, ts, pack }: ReadRow,
  now: number,
  /** How far from the left edge of the points to the right edge, from 0 to 1. */
  share: number,
): string => {
  const parts = [
    `${Pack.ALL.get(pack).book(book)!.name} ${chapter}:${verse}`,
    dayOf(ts, now),
    wpm(speed),
    `${(accuracy * 100).toFixed(1)}%`,
  ];
  return `(() => {
    const text = ${chartReadout}?.innerText ?? "";
    const plots = [...document.querySelectorAll('[data-gt="history-chart"] [data-plot]')];
    return ${JSON.stringify(parts)}.every((part) => text.includes(part)) && plots.length === 2 && plots.every((plot) => {
      const line = plot.querySelector('[data-gt="reading-line"] line')?.getBoundingClientRect();
      const lines = plot.querySelector('[data-line="10"]')?.getBoundingClientRect();
      return line != null && lines != null && Math.abs(line.left - (lines.left + ${share} * lines.width)) < 2;
    });
  })()`;
};

/** A word for how a period went against his usual, by what was measured. */
export type WayWords = { readonly speed: RegExp; readonly accuracy: RegExp };

/**
 * ISC-185: the open row "How you're doing". `day` and `week` are the words each column must say; left out, any of the
 * words the criterion names.
 */
export const doingLacks = (
  verses: { readonly day: number; readonly week: number },
  words: { readonly day?: WayWords; readonly week?: WayWords } = {},
): string =>
  list(`
  const row = document.querySelector('details[data-row="now"]');
  if (row?.open !== true) return ["the open row"];
  const table = row.querySelector('[data-gt="doing"]');
  const lines = [...(table?.querySelectorAll("tbody tr") ?? [])];
  // Where a phone has no table head, each cell names its column.
  const heads = [...(table?.querySelectorAll("thead th") ?? [])].map((th, i) =>
    flat(th) || flat(lines[0]?.querySelectorAll("td")[i]));
  need("three columns: today, the last 7 days, his usual", heads.length === 3 &&
    /^today/i.test(heads[0]) && /7 days/i.test(heads[1]) && /usual/i.test(heads[2]));
  const counts = heads.map((head) => Number(/([\\d,]+) verses?\\b/i.exec(head)?.[1].replace(",", "")));
  need("the number of verses behind each column (" + counts.map((n) => n || "none").join(", ") + ")",
    counts[0] === ${verses.day} && counts[1] === ${verses.week} && counts[2] > 0);
  const any = { speed: /same|faster|slower/i, accuracy: /same|more misses|fewer misses/i };
  const wanted = { day: ${wordsText(words.day)}, week: ${wordsText(words.week)} };
  const shapes = new Map();
  for (const [title, of, number] of [["Words a minute", "speed", /\\d+\\.\\d/], ["Keys right", "accuracy", /\\d+\\.\\d%/]]) {
    const cells = [...(lines.find((e) => flat(e.querySelector("th")).toLowerCase() === title.toLowerCase())?.querySelectorAll("td") ?? [])];
    need(title + ": a number in each column", cells.length === 3 && cells.every((cell) => number.test(flat(cell))));
    for (const [i, column] of ["day", "week"].entries()) {
      const word = (wanted[column] ?? any)[of];
      const mark = cells[i]?.querySelector("[data-way]") ?? cells[i];
      const ok = word.test(flat(mark)) && said(mark);
      need(title + ", " + column + ": the word " + word + " with a shape", ok);
      if (ok) shapes.set(/same/i.test(flat(mark)) ? "same" : /faster|fewer/i.test(flat(mark)) ? "better" : "worse", shapeOf(mark).outerHTML);
    }
  }
  need("another shape for each way", new Set(shapes.values()).size === shapes.size);
  // The word is decided from the share of keys right, so the numbers beside it are of that share too: a count for each
  // verse can point the other way when the verses are longer than usual.
  const sentence = flat(row.querySelector('[data-gt="doing-said"]'));
  const [, way, his, usual] = /with (fewer misses|more misses|the usual misses): about (\\d+\\.\\d) missed keys in every 100\\. You usually miss (\\d+\\.\\d)\\./i.exec(sentence) ?? [];
  need("missed keys in every 100, his and his usual (" + sentence + ")", way != null);
  need("the two numbers of misses the way their word says", /fewer/i.test(way) ? Number(his) < Number(usual) :
    /more/i.test(way) ? Number(his) > Number(usual) : way != null);
  need("no missed keys a verse", !/missed keys? a verse/i.test(flat(row)));
`);

const wordsText = (words: WayWords | undefined) =>
  words == null
    ? "null"
    : `{ speed: ${words.speed}, accuracy: ${words.accuracy} }`;

/** ISC-199: the result of a finished drill of so many words, each with its numbers in Read before and in the drill. */
export const drillResultLacks = (words: number): string =>
  list(`
  const result = document.querySelector('[data-gt="drill-result"]');
  if (result == null) return ["the drill's result"];
  const rows = [...result.querySelectorAll("tbody tr")];
  need("a line for each of the ${words} words (" + rows.length + ")", rows.length === ${words});
  for (const row of rows) {
    const name = flat(row.querySelector("th"));
    need("the word of each line", name !== "");
    const [speed, misses, change] = [...row.querySelectorAll("td")];
    const two = (cell, number) => (flat(cell).match(number) ?? []).length === 2;
    need(name + ": its speed before and in the drill", two(speed, /\\d+\\.\\d/g));
    need(name + ": its misses before and in the drill", two(misses, /\\d+(\\.\\d+)?/g));
    need(name + ": a word and a shape for the change", /fast|slow|same|miss/i.test(flat(change)) && said(change?.querySelector("[data-way]")));
  }
  need("the day it was done", /\\b[A-Z][a-z]{2} \\d{1,2}\\b/.test(flat(result)));
  need("on to the next chapter", result.querySelector('[data-gt="drill-next"]') != null);
  need("drill them again", [...result.querySelectorAll("button")].some((e) => /again/i.test(flat(e))));
  need("back to Learn", [...result.querySelectorAll("a")].some((e) => new URL(e.href).pathname === "/learn"));
`);

/** ISC-199: a drill left partway says so where it is started again, with what had passed. */
export const drillLeftLacks = (passed: number, words: number): string =>
  list(`
  const left = flat(document.querySelector('[data-gt="drill-left"]'));
  need("that it was not finished", /not finished/i.test(left));
  need("how many words had passed", left.includes("${passed} of ${words}"));
  need("which word had passed", /passed: .*[a-z]/i.test(left));
`);
