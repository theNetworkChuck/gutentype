import { deepStrictEqual, equal, ok } from "node:assert/strict";
import { test } from "node:test";
import { makeTypist, spots } from "../index.ts";

// 4a replaces the fixture with the evidence tests for the detector.
test("the spot fixture describes keyboard progress only", () => {
  const record = makeTypist({ seed: 150 }).verse(
    { pack: "bsb", book: "john", chapter: 1, verse: 1 },
    "Test sentence.",
    10000,
  );
  deepStrictEqual(spots([]), []);
  deepStrictEqual(spots([{ ...record, touch: true }]), []);
  const [weak] = spots([record]);
  ok(weak.name);
  equal(typeof weak.closed, "boolean");
  ok(weak.then.speed > 0 && weak.now.missRate > 0);
});
