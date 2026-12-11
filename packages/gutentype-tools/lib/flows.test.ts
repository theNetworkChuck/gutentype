import { test } from "node:test";
import { deepEqual, isTrue, throws } from "rich-assert";
import { flows, wantedFlows } from "./flows.ts";
import { flowsPage } from "./flows-page.ts";

test("every flow has a capture name of its own", () => {
  const ids = flows.map(({ id }) => id);
  deepEqual([...new Set(ids)], ids);
  isTrue(ids.every((id) => /^[a-z0-9-]+$/.test(id)));
});

test("the page lists every flow", () => {
  const page = flowsPage(flows);
  isTrue(
    flows.every(({ id, proof }) => page.includes(id) && page.includes(proof)),
  );
});

test("only Keybr's theme menus leave", () => {
  deepEqual(
    flows.filter(({ leaves }) => leaves).map(({ id }) => id),
    ["theme-menu", "site-font-menu"],
  );
});

test("the flows asked for", () => {
  const ids = (options: Parameters<typeof wantedFlows>[0]) =>
    wantedFlows(options).map(({ id }) => id);
  deepEqual(
    ids({ only: [], after: false }),
    flows.map(({ id }) => id),
  );
  deepEqual(
    ids({ only: [], after: true }),
    flows.filter(({ leaves }) => !leaves).map(({ id }) => id),
  );
  deepEqual(ids({ only: ["locale"], after: true }), ["locale"]);
  deepEqual(ids({ only: ["theme-menu"], after: false }), ["theme-menu"]);
});

test("a flow the redesign removed is refused, not run", () => {
  throws(
    () => wantedFlows({ only: ["theme-menu"], after: true }),
    /The redesign removed theme-menu/,
  );
  throws(
    () => wantedFlows({ only: ["locale", "site-font-menu"], after: true }),
    /The redesign removed site-font-menu/,
  );
});

test("a flow nobody knows is refused", () => {
  throws(
    () => wantedFlows({ only: ["nope"], after: false }),
    /No such flow: nope/,
  );
});
