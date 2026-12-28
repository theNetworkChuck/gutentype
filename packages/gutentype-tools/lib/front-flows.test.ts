import { test } from "node:test";
import { deepEqual } from "rich-assert";
import { whatMoved } from "./front-flows.ts";

const before = { heading: "0 0 10 10", genesis: "0 20 5 5", jude: "9 20 5 5" };

test("nothing moved when every frame is the server's page", () => {
  deepEqual(whatMoved(before, [before, { ...before }]), []);
});

test("a book that goes away, or one that comes, has moved", () => {
  const { jude, ...rest } = before;
  deepEqual(whatMoved(before, [before, rest]), [
    `jude from ${jude} to nowhere`,
  ]);
  deepEqual(whatMoved(rest, [before]), [`jude from nowhere to ${jude}`]);
});

test("a jump in one frame counts, even when the last frame is right again", () => {
  const jump = { ...before, genesis: "0 24 5 5" };
  deepEqual(whatMoved(before, [before, jump, before]), [
    "genesis from 0 20 5 5 to 0 24 5 5",
  ]);
});
