/* ISC-205: signed out, a browser that also holds an account's verses says so in one line, and shows none of them. */
import { afterEach, beforeEach, test } from "node:test";
import { act, cleanup, render } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { equal, isNotNull, isNull } from "rich-assert";
import { AccountVersesLine } from "./AccountVersesLine.tsx";
import { IdbReadRows } from "./local.ts";
import { readProgress } from "./store.ts";

const page = globalThis as { __PAGE_DATA__?: unknown };
const verse = {
  pack: "bsb",
  book: "john",
  chapter: 1,
  verse: 1,
  speed: 200,
  accuracy: 1,
  ts: 1,
};

async function start() {
  cleanup();
  await readProgress.settled();
  delete page.__PAGE_DATA__;
  await new IdbReadRows().clear();
}
beforeEach(start);
afterEach(start);

/** The line, once this browser has answered. */
async function open() {
  const r = render(
    <MemoryRouter>
      <AccountVersesLine />
    </MemoryRouter>,
  );
  await act(async () => {
    await readProgress.load("bsb");
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
  return r.container.querySelector('[data-gt="account-verses"]');
}

test("signed out, the line says that the browser holds verses for an account, and where to sign in", async () => {
  await new IdbReadRows("someone").put([verse]);
  const line = await open();
  isNotNull(line);
  equal(
    line!.textContent,
    "This browser holds verses for an account. Sign in to see them.",
  );
  equal(line!.querySelector("a")!.getAttribute("href"), "/account");
  equal(readProgress.rows("bsb").length, 0);
});

test("without an account's verses there is no line", async () => {
  await new IdbReadRows().put([verse]);
  isNull(await open());
});

test("signed in there is no line, whoever's verses the browser holds", async () => {
  await new IdbReadRows("someone").put([verse]);
  page.__PAGE_DATA__ = { user: { id: "someone else" } };
  isNull(await open());
});
