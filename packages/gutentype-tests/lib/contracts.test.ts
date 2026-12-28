/*
 * The contract file says what is true: its route list (§ 3) is the site's own, and the share link's fields are the ones
 * a link carries.
 */
import { deepEqual, ok } from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { shareCardFields } from "@gutentype/challenge/lib/share-link.ts";
import { GutentypePaths } from "@gutentype/content";

const text = await readFile(
  new URL("../../gutentype-tools/docs/CONTRACTS.md", import.meta.url),
  "utf-8",
);
const routes = text.slice(
  text.indexOf("## 3. Routes"),
  text.indexOf("## 4. Counters"),
);

test("the contract lists every address, and no other", () => {
  const [list] = /^One list, `GutentypePaths`: .*$/m.exec(routes)!;
  const listed = [...list.matchAll(/`(\/[^`{]*)`/g)].map(([, path]) => path);
  deepEqual(listed.sort(), Object.values(GutentypePaths).sort());
});

test("the contract names the share link's fields, in order", () => {
  ok(
    routes.includes(`\`${shareCardFields.join(", ")}\``),
    `the fields are ${shareCardFields.join(", ")}`,
  );
});
