import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { deepEqual, equal, isTrue, throws } from "rich-assert";
import { type Browser, type Page } from "./browser.ts";
import { type Flow, flows, runFlows, wantedFlows } from "./flows.ts";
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
    ids({ only: [], after: false, signIn: true }),
    flows.map(({ id }) => id),
  );
  deepEqual(
    ids({ only: [], after: true, signIn: false }),
    flows
      .filter(({ leaves, signsIn }) => !leaves && !signsIn)
      .map(({ id }) => id),
  );
  deepEqual(ids({ only: ["locale"], after: true, signIn: false }), ["locale"]);
  deepEqual(ids({ only: ["theme-menu"], after: false, signIn: false }), [
    "theme-menu",
  ]);
  deepEqual(ids({ only: ["account-signed-in"], after: true, signIn: true }), [
    "account-signed-in",
  ]);
});

test("a flow the redesign removed is refused, not run", () => {
  throws(
    () => wantedFlows({ only: ["theme-menu"], after: true, signIn: false }),
    /The redesign removed theme-menu/,
  );
  throws(
    () =>
      wantedFlows({
        only: ["locale", "site-font-menu"],
        after: true,
        signIn: false,
      }),
    /The redesign removed site-font-menu/,
  );
});

test("a flow nobody knows is refused", () => {
  throws(
    () => wantedFlows({ only: ["nope"], after: false, signIn: false }),
    /No such flow: nope/,
  );
});

test("a flow that needs a sign-in is refused without one", () => {
  throws(
    () =>
      wantedFlows({
        only: ["locale", "account-signed-in"],
        after: false,
        signIn: false,
      }),
    /Pass --sign-in to run account-signed-in/,
  );
});

const flow = (id: string, more: Partial<Flow> = {}): Flow => ({
  id,
  address: "/",
  reach: "",
  can: "",
  proof: "",
  fresh: true,
  run: async () => {},
  ...more,
});

/** Runs flows in a browser that is only pretended; the faults are thrown by the pretended pages. */
async function run(
  wanted: readonly Flow[],
  {
    token = null,
    faults = {},
  }: {
    readonly token?: (() => Promise<string>) | null;
    /** How many times each of a browser's doings goes wrong before it goes right. */
    readonly faults?: Record<string, number>;
  } = {},
) {
  const left = { ...faults };
  const act = async <T>(name: string, value: T): Promise<T> => {
    if ((left[name] ?? 0) > 0) {
      left[name] -= 1;
      throw new Error(`${name} failed`);
    }
    return value;
  };
  let launched = 0;
  let closed = 0;
  const page = {
    goTo: () => act("goTo", undefined),
    evaluate: () => act("evaluate", 0),
    screenshot: () => act("screenshot", Buffer.from("png")),
    close: () => act("closePage", undefined),
  } as unknown as Page;
  const launch = async (): Promise<Pick<Browser, "newPage" | "close">> => {
    launched += 1;
    return {
      newPage: () => act("newPage", page),
      close: async () => {
        closed += 1;
      },
    };
  };
  const out = await mkdtemp(join(tmpdir(), "flows-"));
  try {
    const told: string[] = [];
    const outcomes = await runFlows(
      { origin: "http://localhost", out, wanted, token, launch },
      ({ flow, width }) => told.push(`${flow.id} ${width}`),
    );
    equal(closed, launched);
    equal(told.length, outcomes.length);
    return {
      outcomes: outcomes.map(
        ({ flow, width, error }) => `${flow.id} ${width}: ${error ?? "fine"}`,
      ),
      pictures: (await readdir(out)).sort(),
      launched,
    };
  } finally {
    await rm(out, { recursive: true });
  }
}

const fine = ["b 1440: fine", "b 390: fine"];

test("a flow whose token cannot be had fails, and the rest still run", async () => {
  const { outcomes, pictures, launched } = await run(
    [flow("a", { signsIn: true }), flow("b")],
    { token: () => Promise.reject(new Error("no database")) },
  );
  deepEqual(outcomes, ["a 1440: no database", "a 390: no database", ...fine]);
  deepEqual(pictures, ["a-1440.png", "a-390.png", "b-1440.png", "b-390.png"]);
  equal(launched, 1);
});

test("a flow that needs a token and has none does not pass", async () => {
  const { outcomes } = await run([flow("a", { signsIn: true }), flow("b")]);
  deepEqual(outcomes, [
    "a 1440: This flow needs a sign-in token",
    "a 390: This flow needs a sign-in token",
    ...fine,
  ]);
});

test("a flow whose history cannot be seeded fails, and the rest still run", async () => {
  for (const what of ["goTo", "evaluate"]) {
    const { outcomes, pictures } = await run(
      [flow("a", { fresh: undefined }), flow("b")],
      { faults: { [what]: 1 } },
    );
    deepEqual(outcomes, [`a 1440: ${what} failed`, "a 390: fine", ...fine]);
    equal(pictures.length, 4);
  }
});

test("a flow whose picture cannot be taken fails, and the rest still run", async () => {
  const { outcomes, pictures } = await run([flow("a"), flow("b")], {
    faults: { screenshot: 1 },
  });
  deepEqual(outcomes, ["a 1440: screenshot failed", "a 390: fine", ...fine]);
  equal(pictures.length, 3);
});

test("a browser that opens or closes no page is replaced", async () => {
  const opens = await run([flow("a"), flow("b")], { faults: { newPage: 1 } });
  deepEqual(opens.outcomes, ["a 1440: newPage failed", "a 390: fine", ...fine]);
  equal(opens.launched, 2);
  const closes = await run([flow("a"), flow("b")], {
    faults: { closePage: 1 },
  });
  deepEqual(closes.outcomes, ["a 1440: fine", "a 390: fine", ...fine]);
  equal(closes.launched, 2);
});
