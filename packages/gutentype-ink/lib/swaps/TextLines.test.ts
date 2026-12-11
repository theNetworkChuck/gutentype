import { readFileSync } from "node:fs";
import { test } from "node:test";
import { textItemStyle } from "@keybr/textinput-ui/lib/styles.ts";
import { equal, isTrue } from "rich-assert";

/*
 * A letter that runs out of the typing screen is cut off there. Read from the stylesheet, for the test environment has
 * no layout.
 */
test("a word longer than its line goes on in the next one", () => {
  const less = readFileSync(
    new URL("./TextLines.module.less", import.meta.url),
    "utf-8",
  );
  const [, word = ""] = /\.wrap > span \{([^}]*)\}/.exec(less) ?? [];
  isTrue(/max-inline-size: 100%;/.test(word), word);
  isTrue(/overflow-wrap: break-word;/.test(word), word);
  // Keybr's own word says otherwise, inline.
  equal(textItemStyle.whiteSpace, "nowrap");
  isTrue(/white-space: break-spaces !important;/.test(word), word);
});
