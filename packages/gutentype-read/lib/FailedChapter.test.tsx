/*
 * The chapter page while the account's verses could not be read (ISC-16, ISC-99): it says so, offers to try again, takes
 * no verse for the next one from the few it has, and goes to the right one when the rest arrive.
 */
import { afterEach, beforeEach, test } from "node:test";
import { countBible, findNextVerse } from "@gutentype/challenge";
import { writeServed } from "@gutentype/challenge/lib/served.ts";
import { loadBook, Pack } from "@gutentype/content";
import { FakeIntlProvider } from "@keybr/intl";
import { FakeSettingsContext } from "@keybr/settings";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { equal, includes, isNotNull, isNull, isTrue } from "rich-assert";
import { ReadChapterPage } from "./pages/ReadChapterPage.tsx";
import { type VerseRow } from "./progress/rows.ts";
import { readProgress } from "./progress/store.ts";

type State = { readonly loading?: boolean; readonly failed?: boolean };

const john = (...verses: number[]): VerseRow[] =>
  verses.map((verse) => ({
    pack: "bsb",
    book: "john",
    chapter: 1,
    verse,
    speed: 250,
    accuracy: 0.98,
    ts: verse,
  }));

const failed = { failed: true };
const listeners = new Set<() => void>();
let views: ReadonlyMap<string, ReturnType<typeof readProgress.view>>;

/** What the store holds from now on; the pages that are open follow it. */
function set(rows: readonly VerseRow[], state: State = {}): void {
  views = new Map(
    [...Pack.ALL].map(({ id }) => [
      id,
      {
        rows: rows.filter(({ pack }) => pack === id),
        loading: false,
        ...state,
      },
    ]),
  );
  act(() => {
    for (const listener of listeners) listener();
  });
}

beforeEach((t) => {
  const { mock } = t as unknown as typeof test;
  mock.method(readProgress, "load", async () => {});
  mock.method(readProgress, "view", (id: string) => views.get(id)!);
  mock.method(readProgress, "rows", (id: string) => views.get(id)!.rows);
  mock.method(readProgress, "subscribe", (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  });
});

afterEach(() => {
  cleanup();
  listeners.clear();
});

async function open(path = "/read/john/1") {
  const r = render(
    <FakeIntlProvider>
      <FakeSettingsContext>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/read/:book/:chapter" element={<ReadChapterPage />} />
          </Routes>
        </MemoryRouter>
      </FakeSettingsContext>
    </FakeIntlProvider>,
  );
  await r.findByRole("button", { name: "Type verse 10" });
  const active = () =>
    r.container.querySelector<HTMLElement>("[data-gt-active-verse]")?.dataset
      .gtActiveVerse;
  const band = () =>
    r.container.ownerDocument.querySelector(".gt-band__stats")!.textContent!;
  return { ...r, active, band };
}

let clock = 1000;
function type(r: Awaited<ReturnType<typeof open>>, char: string): void {
  clock += 90;
  const event = new InputEvent("input", {
    inputType: "insertText",
    data: char,
  });
  Object.defineProperty(event, "timeStamp", { value: clock });
  act(() => {
    fireEvent(r.getByRole("textbox", { name: "Verse" }), event);
  });
}

test("no verse is taken for the next one, and Try again brings the right one", async (t) => {
  set([], failed);
  const r = await open();
  const retry = t.mock.method(readProgress, "retry", () => {
    set([], { loading: true });
  });
  equal(r.active(), undefined);
  isNotNull(r.queryByText("Your progress could not be loaded."));
  isNotNull(r.queryByText("Press a verse’s number to type it now."));
  isNull(r.queryByText("John 1 is done."));
  includes(r.band(), "Not loaded");
  isNull(/\d/.exec(r.band()));

  fireEvent.click(r.getByRole("button", { name: "Try again" }));
  equal(retry.mock.callCount(), 1);
  equal(r.active(), undefined);
  isNotNull(r.queryByRole("button", { name: "Type verse 10" }));

  set(john(1, 2, 3));
  equal(r.active(), "4");
  isNull(r.queryByRole("button", { name: "Try again" }));
  includes(r.band(), "3 of 51 verses typed");
});

test("the verse the address names is opened, and left when it turns out to be typed", async () => {
  set([], failed);
  const r = await open("/read/john/1?verse=2");
  equal(r.active(), "2");
  set(john(1, 2, 3));
  equal(r.active(), "4");
});

test("the server's next verse is opened when it is in this chapter, with the server's numbers", async (t) => {
  const rows = john(1, 2, 3);
  const served = writeServed(
    countBible(rows, Pack.BSB),
    findNextVerse(rows, Pack.BSB),
  );
  t.mock.method(readProgress, "served", () => served);
  set([], failed);
  const r = await open();
  equal(r.active(), "4");
  isNotNull(r.queryByText("Your latest progress could not be loaded."));
  includes(r.band(), "3 of 51 verses typed");
});

test("someone who picked a verse, or began to type, stays there when the rest arrive", async () => {
  set([], failed);
  const picked = await open();
  fireEvent.click(picked.getByRole("button", { name: "Type verse 2" }));
  equal(picked.active(), "2");
  set(john(1, 2, 3));
  equal(picked.active(), "2");
  cleanup();

  set([], failed);
  const typing = await open("/read/john/1?verse=1");
  // The verse buttons can appear before Keybr attaches the input and Read names it.
  const box = await typing.findByRole("textbox", { name: "Verse" });
  isTrue(document.activeElement === box);
  let blurs = 0;
  box.addEventListener("blur", () => {
    blurs++;
  });
  const stillTyping = () => {
    equal(typing.active(), "1");
    isTrue(typing.getByRole("textbox", { name: "Verse" }) === box);
    isTrue(document.activeElement === box);
    equal(blurs, 0);
  };
  type(typing, "I");
  set([], { loading: true });
  stillTyping();
  set(john(1, 2, 3));
  stillTyping();
});

test("the verse after one just finished is left too, when it turns out to be typed", async (t) => {
  t.mock.method(readProgress, "record", (row: VerseRow) => {
    set([row], failed);
  });
  set([], failed);
  const r = await open("/read/john/1?verse=2");
  await r.findByRole("textbox", { name: "Verse" });
  for (const char of (await loadBook(Pack.BSB, "john")).chapters[0][1]) {
    type(r, char);
  }
  equal(r.active(), "3");
  set(john(1, 2, 3, 4));
  equal(r.active(), "5");
});

test("a chapter whose verses are all here is done, whatever else could not be read", async () => {
  set(john(...Array.from({ length: 51 }, (_, i) => i + 1)), failed);
  const r = await open();
  equal(r.active(), undefined);
  isNotNull(r.queryByText("John 1 is done."));
  isNull(r.queryByText("Press a verse’s number to type it now."));
});
