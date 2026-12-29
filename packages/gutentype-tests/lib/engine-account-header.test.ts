import { equal } from "node:assert/strict";
import { test } from "node:test";
import { accountHeader as contentHeader } from "@gutentype/content";
import { accountHeader as engineHeader } from "@gutentype/engine";

test("keystroke sync names the same account header as the rest of the site", () => {
  equal(engineHeader, contentHeader);
  equal(engineHeader, "X-Gutentype-Account");
});
