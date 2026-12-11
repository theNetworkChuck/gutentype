import { readFileSync } from "node:fs";
import { test } from "node:test";
import { isNotNull, isTrue } from "rich-assert";

/*
 * Every chapter's number sits inside its own frame on the film strip. Read from the stylesheet, for the test environment
 * has no layout: a frame may not be made narrower than the widest thing drawn in one.
 */

const less = readFileSync(
  new URL("./styles/parts.less", import.meta.url),
  "utf-8",
).replace(/\s+/g, " ");

function px(pattern: RegExp): number {
  const found = pattern.exec(less);
  isNotNull(found, `parts.less has no ${pattern}`);
  return Number(found[1]);
}

// The Read index draws a strip for a book of up to 36 chapters.
const digits = 2;
// A digit of IBM Plex Mono is this much of the font size wide.
const digitWidth = 0.6;

test("a film strip's frame is never narrower than a chapter's number", () => {
  const frame = px(
    /\.gt-strip \{[^@]*grid-template-columns: repeat\(auto-fit, minmax\((\d+)px, 1fr\)\);/,
  );
  const size = px(/\.gt-fr \{[^}]*font: 600 ([\d.]+)px/);
  // The chapter in progress has its number in a box of its own, after a gap.
  const gap = px(/\.gt-fr--work \{[^}]*padding-inline-start: (\d+)px/);
  const box = px(/\.gt-fr--work \{[^}]*> span \{ padding: \d+px (\d+)px;/);
  const widest = gap + box + digits * digitWidth * size + box;
  isTrue(frame >= widest, `a frame of ${frame}px holds ${widest}px`);
  // Frames that do not fit go to the next row, and are not squeezed into one.
  isTrue(!/\.gt-strip \{[^@]*grid-auto-flow: column;/.test(less));
});
