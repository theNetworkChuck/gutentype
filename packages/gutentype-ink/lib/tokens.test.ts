import { readFileSync } from "node:fs";
import { test } from "node:test";
import { themePropsMap } from "@keybr/themes";
import { deepEqual, isTrue } from "rich-assert";
import { inForce, plain, resolve, type Surface, tokenBlock } from "./sheet.ts";

const fixture: Record<Surface, Record<string, string>> = JSON.parse(
  readFileSync(
    new URL("../../gutentype-tools/fixtures/ink-tokens.json", import.meta.url),
    "utf-8",
  ),
);

test("every ink token is the frozen one, in both skins and on the screen", () => {
  for (const surface of ["night", "kraft", "screen"] as const) {
    const ours = tokenBlock(surface);
    const wrong = Object.entries(fixture[surface])
      .filter(([name, value]) => plain(ours.get(name) ?? "") !== plain(value))
      .map(([name, value]) => `${name}: ${ours.get(name)}, frozen ${value}`);
    deepEqual(wrong, [], surface);
  }
});

test("both skins set every color Keybr's own pages read", () => {
  const names = Object.keys(themePropsMap);
  isTrue(names.length > 40, String(names.length));
  for (const skin of ["night", "kraft"] as const) {
    for (const screen of [false, true]) {
      const scope = inForce(skin, screen);
      for (const name of names) {
        isTrue(scope.has(name), `${skin}${screen ? " screen" : ""}: ${name}`);
        // Follows every var() to a value, so a name that points nowhere fails here.
        isTrue(resolve(`var(${name})`, scope) !== "", name);
      }
    }
  }
});
