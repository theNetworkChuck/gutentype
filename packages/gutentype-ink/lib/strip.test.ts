import { readFileSync } from "node:fs";
import { test } from "node:test";
import { deepEqual, isNotNull, isTrue } from "rich-assert";

/*
 * Every chapter's number sits inside its own frame on the film strip. Read from the stylesheet, for the test environment
 * has no layout: no window may make a frame narrower than the widest thing drawn in one.
 */

const less = readFileSync(
  new URL("./styles/parts.less", import.meta.url),
  "utf-8",
)
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/\s+/g, " ");

function px(pattern: RegExp): number {
  const found = pattern.exec(less);
  isNotNull(found, `parts.less has no ${pattern}`);
  return Number(found[1]);
}

/** The strip's own rule, and what it says for a phone. */
const strip = less.slice(
  less.indexOf(":root .gt-strip {"),
  less.indexOf(".gt-fr {"),
);

test("every window leaves a frame at least what it must hold", () => {
  const columns = [...strip.matchAll(/grid-template-columns: ([^;]+);/g)].map(
    ([, value]) => value.replace(/\( /g, "(").replace(/ \)/g, ")"),
  );
  deepEqual(columns, [
    "repeat(auto-fit, minmax(var(--fr-least), 1fr))",
    'repeat(auto-fill, minmax(~"max(var(--fr-least), (100% - 24px) / 7 - 1px)", 1fr))',
  ]);
  // Frames that do not fit go to the next row, and are not squeezed into one.
  isTrue(!/grid-auto-(flow|columns)/.test(strip), strip);
});

test("a frame holds a chapter's number and the box round the one in progress", () => {
  // The Read index draws a strip for a book of up to 36 chapters.
  const digits = px(/--fr-least: calc\((\d+)ch \+ \d+px\);/);
  isTrue(digits >= String(36).length);
  const besides = px(/--fr-least: calc\(\d+ch \+ (\d+)px\);/);
  const gap = px(/\.gt-fr--work \{[^}]*padding-inline-start: (\d+)px/);
  const box = px(/\.gt-fr--work \{[^}]*> span \{ padding: \d+px (\d+)px;/);
  isTrue(besides >= gap + 2 * box, `${besides}px for ${gap} + 2 * ${box}px`);
  // A digit is measured in the strip's font: the frames draw theirs in the same one.
  isTrue(/font: 600 [\d.]+px \/ 1 var\(--mono\);/.test(strip), strip);
  isTrue(!/\.gt-fr \{[^}]*font/.test(less));
});
