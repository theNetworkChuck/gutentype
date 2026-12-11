import { readFileSync } from "node:fs";
import { test } from "node:test";
import { isTrue } from "rich-assert";

/*
 * ISC-5: a key held on, as Caps Lock can be, is told from the others by shape: its frame and the line under its name.
 * Read from the stylesheets, which the test environment loads as class names only.
 */

function rule(file: string, selector: string): string {
  const less = readFileSync(new URL(file, import.meta.url), "utf-8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\s+/g, " ");
  const at = less.indexOf(`${selector} {`);
  isTrue(at >= 0, `${file} has no ${selector}`);
  let end = less.indexOf("{", at);
  for (let depth = 1; depth > 0;) {
    end += 1;
    depth += less[end] === "{" ? 1 : less[end] === "}" ? -1 : 0;
  }
  return less.slice(at, end);
}

test("Keybr's drawn keyboard shows a key that is held on", () => {
  const toggled = rule("./swaps/Key.module.less", ".toggledKey");
  isTrue(/\.button \{[^}]*stroke-width: 6;/.test(toggled), toggled);
  // Over the dots and dashes of the finger zones.
  isTrue(/\.button \{[^}]*stroke-dasharray: none;/.test(toggled), toggled);
  isTrue(/\.symbol \{[^}]*text-decoration: underline;/.test(toggled), toggled);
});

test("Learn's keyboard shows a key that is held on", () => {
  const file = "../../gutentype-pages/lib/practice/Practice.module.less";
  isTrue(/box-shadow: inset 0 0 0 2px/.test(rule(file, ".keyToggled")));
  isTrue(
    /text-decoration: underline/.test(rule(file, ".keyToggled .keyLabel")),
  );
});
