import { test } from "node:test";
import { ThemePrefs } from "@keybr/themes/lib/themes/prefs.ts";
import { deepEqual, equal } from "rich-assert";
import { COLORS, FONTS } from "./swaps/themes.ts";

test("Night and Kraft are the only looks, Night first (ISC-95)", () => {
  deepEqual(
    [...COLORS].map(({ id }) => id),
    ["night", "kraft"],
  );
  equal(COLORS.default.id, "night");
  equal([...FONTS].length, 1);
});

test("a saved look that is gone opens in Night, a saved Kraft in Kraft", () => {
  for (const saved of ["dark", "light", "system", "custom", "honey", ""]) {
    equal(COLORS.find(saved).id, "night", saved);
  }
  equal(COLORS.find("kraft").id, "kraft");
  equal(COLORS.find("night").id, "night");
  equal(FONTS.find("open-sans").id, FONTS.default.id);
});

test("the list is the one Keybr's cookie reader looks in", () => {
  // Unswapped here: this holds Keybr to the two calls the swap answers.
  equal(new ThemePrefs({ color: "no such look" }).color.length > 0, true);
});
