import { type Phrase } from "../words.ts";
import { type DrillBlocklist } from "./index.ts";

/** What the beginner's lists let into a drill (ISC-53). They hold lowercase words of a to z, as the lessons do. */
export type Safe = {
  /** Whether a whole verse can be a drill: it holds no blocklisted word. */
  verse(text: string): boolean;
  /**
   * The phrase without the words around its marked part that the lists keep out: a blocklisted word and all beyond it,
   * and a divine name at the edge, which only ever stands between words of its own verse. Null where the marked part
   * itself is kept out.
   */
  phrase(phrase: Phrase): Phrase | null;
};

export function safeFrom({ blocklist, divineNames }: DrillBlocklist): Safe {
  const blocked = new Set(blocklist);
  const divine = new Set(divineNames);
  const wordsOf = (text: string) => text.toLowerCase().match(/[a-z]+/g) ?? [];
  const holdsBlocked = (text: string) =>
    wordsOf(text).some((word) => blocked.has(word));
  // Punctuation that stands by itself is no word to begin or end with either.
  const noEdge = (word: string | undefined) => word == null || divine.has(word);
  return {
    verse: (text) => !holdsBlocked(text),
    phrase({ text, start, mark: [from, to] }) {
      const tokens = tokensOf(text);
      const touched = tokens.filter(
        (token) => token.end > from && token.start < to,
      );
      if (
        touched.length === 0 ||
        touched.some((token) => holdsBlocked(token.text))
      )
        return null;
      const first = tokens.indexOf(touched[0]);
      const last = first + touched.length - 1;
      let left = first;
      while (left > 0 && !holdsBlocked(tokens[left - 1].text)) left--;
      let right = last;
      while (right + 1 < tokens.length && !holdsBlocked(tokens[right + 1].text))
        right++;
      const begins = (i: number) => noEdge(wordsOf(tokens[i].text)[0]);
      const ends = (i: number) => noEdge(wordsOf(tokens[i].text).at(-1));
      while (left < first && begins(left)) left++;
      while (right > last && ends(right)) right--;
      if (begins(left) || ends(right)) return null;
      const cut = tokens[left].start;
      const { end } = tokens[right];
      // The space after a comma, with nothing left behind it.
      if (from < cut || to > end) return null;
      return {
        text: [...text].slice(cut, end).join(""),
        start: start + cut,
        mark: [from - cut, to - cut],
      };
    },
  };
}

/** The runs without a space, and where they are in code points. */
function tokensOf(text: string) {
  const tokens: { text: string; start: number; end: number }[] = [];
  let at = 0;
  for (const part of text.split(/(\s+)/u)) {
    const end = at + [...part].length;
    if (part.trim() !== "") tokens.push({ text: part, start: at, end });
    at = end;
  }
  return tokens;
}
