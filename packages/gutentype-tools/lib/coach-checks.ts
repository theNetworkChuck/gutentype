import { type Visit } from "./flows.ts";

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
  const flat = (e) => (e?.innerText ?? "").replace(/\\s+/g, " ").trim();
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
