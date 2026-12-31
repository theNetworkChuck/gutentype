import { afterEach, mock, test } from "node:test";
import { ScoreReadout } from "@gutentype/challenge";
import {
  keysAgreement,
  type KeysMissing,
  type KeysSnapshot,
  keysStore,
  type KeysSyncResult,
  makeTypist,
  type TypedVerse,
} from "@gutentype/engine";
import {
  act,
  cleanup,
  fireEvent,
  render,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { equal, isFalse, isNull, isTrue } from "rich-assert";
import { keysCopy } from "../account/keys.ts";
import { KeysLine } from "./KeysLine.tsx";

afterEach(() => {
  cleanup();
  delete (globalThis as any).__PAGE_DATA__;
});

const account = { id: "made-up-1", email: "reader@example.com" };
const typist = makeTypist({ seed: 4 });
const typed = (count: number): TypedVerse[] =>
  Array.from({ length: count }, (_, i) =>
    typist.verse(
      { pack: "bsb", book: "john", chapter: 1, verse: i + 1 },
      "In the beginning was the Word.",
      1_000_000 + i * 60_000,
    ),
  );

const none: KeysMissing = {
  unsent: 0,
  clock: 0,
  overlap: 0,
  text: 0,
  full: 0,
};

/** A record and its account, with what the line asks of them. */
function world({
  records = 3,
  agreed = false,
  opens = "consent-required" as KeysSyncResult,
  missing = none,
} = {}) {
  const snapshot: KeysSnapshot = {
    owner: account.id,
    records: typed(records),
    pending: false,
    temporary: false,
  };
  const state = { agreed, missing };
  const agree = mock.fn(async (_id: string): Promise<KeysSyncResult> => {
    state.agreed = true;
    state.missing = none;
    return "synced";
  });
  return {
    agree,
    service: {
      open: async () => opens,
      agreed: () => state.agreed,
      agree,
      missing: async () => state.missing,
    },
    store: {
      getSnapshot: () => snapshot,
      subscribe: () => () => {},
    },
  };
}

async function show(props: Parameters<typeof KeysLine>[0]) {
  const { container } = render(
    <MemoryRouter>
      <KeysLine {...props} />
    </MemoryRouter>,
  );
  await act(async () => {});
  const line = () =>
    container.querySelector<HTMLElement>('[data-gt="keys-line"]')!;
  return {
    line,
    state: () => line().dataset.state,
    shape: () => line().querySelector<HTMLElement>(".gt-sym")!.dataset.sym,
    text: () => line().textContent!.replace(/\s+/g, " ").trim(),
  };
}

test("ISC-204: signed out, they stay in this browser and signing in can keep them", async () => {
  const { service, store, agree } = world();
  const { state, shape, text, line } = await show({
    account: null,
    service,
    store,
  });
  equal(state(), "signed-out");
  equal(shape(), "ring");
  equal(
    text(),
    "Your keystrokes stay in this browser. Signing in can keep them. Sign in",
  );
  equal(line().querySelector("a")!.getAttribute("href"), "/account");
  isNull(line().querySelector("button"));
  equal(agree.mock.callCount(), 0);
});

test("ISC-204: not agreed, the sentence and I agree; after the press, saved with the count", async () => {
  const { service, store, agree } = world();
  const { state, shape, text, line } = await show({ account, service, store });
  equal(state(), "ask");
  equal(shape(), "ring");
  equal(
    text(),
    `Your keystrokes are only in this browser. ${keysCopy.ask}I agree`,
  );
  equal(agree.mock.callCount(), 0);
  await act(async () => {
    fireEvent.click(line().querySelector("button")!);
  });
  equal(agree.mock.callCount(), 1);
  equal(agree.mock.calls[0].arguments[0], account.id);
  equal(state(), "saved");
  equal(shape(), "tick");
  equal(text(), "Saved to your account · 3 verses.");
});

test("ISC-204: not agreed with nothing typed does not claim keystrokes are in the browser", async () => {
  const { service, store } = world({ records: 0 });
  const { text } = await show({ account, service, store });
  isTrue(
    text().startsWith("Your keystrokes are not saved to your account yet."),
  );
});

test("ISC-204: some still waiting are counted apart from the saved ones", async () => {
  const { service, store } = world({
    records: 5,
    agreed: true,
    opens: "synced",
    missing: { ...none, unsent: 2 },
  });
  const { state, shape, text } = await show({ account, service, store });
  equal(state(), "waiting");
  equal(shape(), "half");
  equal(
    text(),
    "Saved to your account · 3 verses. 2 verses waiting to be sent to your account.",
  );
});

test("ISC-204: an account that could not be reached is not said to have them", async () => {
  for (const [unsent, state, words] of [
    [
      0,
      "unknown",
      "Not checked. Your account could not be reached, so it is not known whether all your keystrokes are saved.",
    ],
    [1, "waiting", "1 verse waiting to be sent to your account."],
  ] as const) {
    const { service, store } = world({
      agreed: true,
      opens: "unavailable",
      missing: { ...none, unsent },
    });
    const line = await show({ account, service, store });
    equal(line.state(), state);
    equal(line.text(), words);
    cleanup();
  }
});

test("ISC-204: verses the account refused for good are said, not counted as waiting", async () => {
  const missing = { ...none, overlap: 1 };
  const { service, store } = world({
    records: 2,
    agreed: true,
    opens: "synced",
    missing,
  });
  const { text } = await show({ account, service, store });
  isTrue(text().includes("Saved to your account · 2 verses."));
  isTrue(text().includes(keysCopy.notKept(missing)[0]));
  isFalse(text().includes("waiting"));
});

test("ISC-204, ISC-167: with the real record and agree, no keystroke is sent before the press", async (t) => {
  const id = "made-up-2";
  const sent: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    sent.push(`${init.method} ${url.split("?")[0]}`);
    return Response.json(
      init.method === "GET" ? { rows: [], next: null } : { notKept: [] },
    );
  });
  const writes = () => sent.filter((request) => !request.startsWith("GET "));
  keysStore.record(typed(1)[0]);
  await keysStore.settled();
  const { line, state } = await show({ account: { id } });
  await waitFor(() => equal(state(), "ask"));
  equal(writes().length, 0);
  isFalse(keysAgreement.has(id));
  fireEvent.click(line().querySelector("button")!);
  await waitFor(() => equal(state(), "saved"));
  isTrue(keysAgreement.has(id));
  equal(writes().length, 1);
  keysAgreement.forget(id);
});

test("ISC-204: where a rank cannot show for this reason, the score says so and points at it", () => {
  (globalThis as any).__PAGE_DATA__ = {
    user: { id: "made-up-3", email: null, externalId: [] },
    settings: null,
  };
  const view = { state: "ready", score: 515, rank: null } as const;
  const draw = (keysAt?: "line") => {
    cleanup();
    const { container } = render(
      <MemoryRouter>
        <ScoreReadout view={view} keysAt={keysAt} />
      </MemoryRouter>,
    );
    return container.querySelector<HTMLElement>('[data-gt="score-unranked"]');
  };
  equal(
    draw("line")!.textContent,
    "Not ranked: your keystrokes are not saved. Save them below",
  );
  equal(draw("line")!.querySelector("a")!.getAttribute("href"), "#keys");
  equal(draw()!.querySelector("a")!.getAttribute("href"), "/account");
  keysAgreement.give("made-up-3");
  isNull(draw("line"));
  keysAgreement.forget("made-up-3");
  delete (globalThis as any).__PAGE_DATA__;
  isNull(draw("line"));
});
