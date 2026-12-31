import { deepStrictEqual, equal, ok } from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { loadBook, Pack } from "@gutentype/content";
import {
  keysAgreement,
  keysStore,
  makeTypist,
  replay,
  score,
  spreadPath,
} from "@gutentype/engine";
import { FakeIntlProvider } from "@keybr/intl";
import { FakeSettingsContext } from "@keybr/settings";
import {
  act,
  cleanup,
  createEvent,
  fireEvent,
  render,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { ReadChapterPage } from "./pages/ReadChapterPage.tsx";
import { IdbReadRows } from "./progress/local.ts";
import { readProgress } from "./progress/store.ts";

type Device = "phone" | "laptop" | "desktop";

function primaryInput(t: TestContext, device: Device) {
  const previous = Object.getOwnPropertyDescriptor(navigator, "maxTouchPoints");
  Object.defineProperty(navigator, "maxTouchPoints", {
    get: () => (device === "desktop" ? 0 : 5),
    configurable: true,
  });
  const pointer = Object.getOwnPropertyDescriptor(globalThis, "matchMedia");
  Object.defineProperty(globalThis, "matchMedia", {
    configurable: true,
    value: (query: string) => ({
      matches:
        device === "phone"
          ? [
              "(pointer: coarse)",
              "(hover: none)",
              "(hover: none) and (pointer: coarse)",
            ].includes(query)
          : query === "(pointer: fine)",
      addEventListener() {},
      removeEventListener() {},
    }),
  });
  t.after(() => {
    if (previous) Object.defineProperty(navigator, "maxTouchPoints", previous);
    else Reflect.deleteProperty(navigator, "maxTouchPoints");
    if (pointer) Object.defineProperty(globalThis, "matchMedia", pointer);
    else Reflect.deleteProperty(globalThis, "matchMedia");
  });
  return (next: Device) => {
    device = next;
  };
}

test("ISC-148, ISC-149, ISC-161: only finished Read verses change the record and the band", async (t) => {
  const switchTo = primaryInput(t, "laptop");
  t.after(async () => {
    cleanup();
    await keysStore.settled();
    await readProgress.settled();
  });
  const requests = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(null, { status: 204 }),
  );
  const typist = makeTypist({ seed: 148 });
  const ref = { pack: "bsb", book: "john", chapter: 11, verse: 35 };
  const text = (await loadBook(Pack.BSB, "john")).chapters[10][34];
  await keysStore.load();
  for (let i = 0; i < 24; i++)
    keysStore.record(typist.verse(ref, text, 10000 * (i + 1)));
  await keysStore.settled();
  const r = render(
    <FakeIntlProvider>
      <FakeSettingsContext>
        <MemoryRouter initialEntries={["/read/john/11?verse=35"]}>
          <Routes>
            <Route path="/read/:book/:chapter" element={<ReadChapterPage />} />
          </Routes>
        </MemoryRouter>
      </FakeSettingsContext>
    </FakeIntlProvider>,
  );
  const box = await r.findByRole("textbox", { name: "Verse" });
  const band = () =>
    r.container.querySelector<HTMLElement>('.gt-band__stats [data-gt="score"]');
  // The score shows before the 25 verses a rank needs.
  const before = keysStore.getSnapshot().records;
  equal(before.length, 24);
  await waitFor(() =>
    equal(band()?.dataset.score, String(score(before).score)),
  );
  let at = 1000;
  function type(char: string, keyboard: boolean) {
    if (keyboard) fireEvent.keyDown(box, { key: char, code: "KeyA" });
    const event = new InputEvent("input", {
      inputType: "insertText",
      data: char,
    });
    Object.defineProperty(event, "timeStamp", { value: (at += 150) });
    fireEvent(box, event);
    if (keyboard) fireEvent.keyUp(box, { key: char, code: "KeyA" });
  }
  type("z", true);
  type("x", true);
  for (const ch of text.slice(0, -1)) type(ch, true);
  equal(keysStore.getSnapshot().records.length, 24);
  type(text.at(-1)!, true);
  await act(() => keysStore.settled());
  const records = keysStore.getSnapshot().records;
  equal(records.length, 25);
  const verse = records.at(-1)!;
  equal(verse.touch, false);
  equal(verse.keys[0].wrong, "z");
  equal(verse.keys.map((key) => key.expected).join(""), text);
  const { speed, accuracy } = replay(verse);
  deepStrictEqual(readProgress.rows(ref.pack), [
    { ...ref, ts: verse.finishedAt, speed, accuracy },
  ]);
  equal(band()?.dataset.score, String(score(records).score));
  fireEvent.click(r.getByRole("button", { name: "Type verse 35" }));
  for (const ch of text.slice(0, -1)) type(ch, false);
  switchTo("phone");
  type(text.at(-1)!, false);
  await act(() => keysStore.settled());
  const again = keysStore.getSnapshot().records;
  equal(again.length, 26);
  equal(again.at(-1)?.touch, true);
  equal(readProgress.rows(ref.pack).length, 1);
  equal(band()?.dataset.score, String(score(records).score));
  deepStrictEqual(
    requests.mock.calls.map((call) => call.arguments[0]),
    [spreadPath],
  );
});

async function openChapter(t: TestContext, chapter: number) {
  t.after(async () => {
    cleanup();
    await keysStore.settled();
    await readProgress.settled();
  });
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(null, { status: 204 }),
  );
  const verses = (await loadBook(Pack.BSB, "john")).chapters[chapter - 1];
  const r = render(
    <FakeIntlProvider>
      <FakeSettingsContext>
        <MemoryRouter initialEntries={[`/read/john/${chapter}?verse=1`]}>
          <Routes>
            <Route path="/read/:book/:chapter" element={<ReadChapterPage />} />
          </Routes>
        </MemoryRouter>
      </FakeSettingsContext>
    </FakeIntlProvider>,
  );
  const box = await r.findByRole("textbox", { name: "Verse" });
  let at = 1000;
  const input = (char: string, delay = 150) => {
    const event = new InputEvent("input", {
      inputType: "insertText",
      data: char,
    });
    Object.defineProperty(event, "timeStamp", { value: (at += delay) });
    fireEvent(box, event);
  };
  const type = (text: string) => {
    for (const char of text) {
      fireEvent.keyDown(box, { key: char, code: "KeyA" });
      input(char);
      fireEvent.keyUp(box, { key: char, code: "KeyA" });
    }
  };
  const active = () =>
    Number(
      r.container.querySelector<HTMLElement>("[data-gt-active-verse]")?.dataset
        .gtActiveVerse,
    );
  await waitFor(() => equal(active(), 1));
  return { box, verses, input, type, active };
}

for (const [i, method] of (["Dead", "Process"] as const).entries()) {
  test(`ISC-148, ISC-161: ${method} input stays keyboard on a touch laptop`, async (t) => {
    const switchTo = primaryInput(t, "laptop");
    const { box, verses, input, type, active } = await openChapter(t, 3 + i);
    const char = verses[0][0];
    const key = { key: method, code: method === "Dead" ? "Quote" : "KeyA" };
    fireEvent.keyDown(box, key);
    fireEvent.keyUp(box, key);
    if (method === "Process") {
      fireEvent.compositionStart(box);
      fireEvent.compositionUpdate(box, { data: char });
      const commit = createEvent.compositionEnd(box, { data: char });
      Object.defineProperty(commit, "timeStamp", { value: 1000 });
      fireEvent(box, commit);
    } else {
      input(char);
    }
    // A correction delivered without a keydown is not proof of touch either.
    type(verses[0].slice(1, -1));
    input(verses[0].at(-1)!);
    equal(active(), 2);
    const saved = keysStore.getSnapshot().records.at(-1)!;
    equal(saved.chapter, 3 + i);
    equal(saved.touch, false);
    equal(score([saved]).keyboardVerses, 1);
    switchTo("phone");
    for (const ch of verses[1]) input(ch);
    equal(active(), 3);
    equal(keysStore.getSnapshot().records.at(-1)?.touch, true);
  });
}

test("ISC-148, ISC-161: desktop input without keydowns counts as keyboard at finish", async (t) => {
  const switchTo = primaryInput(t, "phone");
  const { verses, input, active } = await openChapter(t, 5);
  // Finish the first verse in desktop mode, then type a whole verse there.
  for (const ch of verses[0].slice(0, -1)) input(ch);
  switchTo("desktop");
  input(verses[0].at(-1)!);
  for (const ch of verses[1]) input(ch);
  equal(active(), 3);
  const saved = keysStore.getSnapshot().records.slice(-2);
  deepStrictEqual(
    saved.map((row) => row.touch),
    [false, false],
  );
  equal(score(saved).keyboardVerses, 2);
});

test("ISC-148, ISC-161: phone keydowns with code KeyA stay touch", async (t) => {
  primaryInput(t, "phone");
  const { verses, type, active } = await openChapter(t, 6);
  type(verses[0]);
  equal(active(), 2);
  const saved = keysStore.getSnapshot().records.at(-1)!;
  equal(saved.chapter, 6);
  equal(saved.touch, true);
  equal(score([saved]).keyboardVerses, 0);
});

test("ISC-148, ISC-161: a touch laptop with only Unidentified keys counts as keyboard", async (t) => {
  primaryInput(t, "laptop");
  const { box, verses, input, active } = await openChapter(t, 7);
  const key = { key: "Unidentified", code: "KeyA" };
  for (const ch of verses[0]) {
    fireEvent.keyDown(box, key);
    input(ch);
    fireEvent.keyUp(box, key);
  }
  equal(active(), 2);
  const saved = keysStore.getSnapshot().records.at(-1)!;
  equal(saved.chapter, 7);
  equal(saved.touch, false);
  equal(score([saved]).keyboardVerses, 1);
});

test("ISC-148: a rejected interval and a throwing capture store cannot lose progress or stall typing", async (t) => {
  const { verses, input, type, active } = await openChapter(t, 1);
  const capture = t.mock.method(keysStore, "record", () => {
    throw new Error("capture unavailable");
  });
  // Keybr can still compute the verse statistics from the endpoints.
  // The backwards middle timestamp makes recordVerse reject the interval.
  input(verses[0][0]);
  input(verses[0][1], -1);
  type(verses[0].slice(2));
  equal(capture.mock.callCount(), 0);
  equal(active(), 2);
  type(verses[1]);
  equal(capture.mock.callCount(), 1);
  equal(active(), 3);
  capture.mock.restore();
  type(verses[2]);
  equal(active(), 4);
  const memory = readProgress.rows("bsb").filter((row) => row.chapter === 1);
  deepStrictEqual(
    memory.map((row) => row.verse),
    [1, 2, 3],
  );
  ok(memory.every((row) => row.accuracy === 1 && row.speed > 0));
  await act(() => readProgress.settled());
  deepStrictEqual(
    (await new IdbReadRows().read("bsb")).filter((row) => row.chapter === 1),
    memory,
  );
  equal(keysStore.getSnapshot().records.at(-1)?.verse, 3);
});

test("ISC-167: a rejected sync is contained and the next finish tries again", async (t) => {
  const { verses, type, active } = await openChapter(t, 2);
  const globals = globalThis as typeof globalThis & { __PAGE_DATA__?: unknown };
  const original = globals.__PAGE_DATA__;
  const id = "reader";
  globals.__PAGE_DATA__ = {
    user: { id, externalId: [], email: "reader@example.com" },
  };
  t.after(async () => {
    globals.__PAGE_DATA__ = original;
    await keysStore.setOwner(null);
  });
  await act(() => keysStore.setOwner(id));
  // The agreement lookup is inside the async syncKeys call. Its first failure
  // must not escape as an unhandled rejection, which the test runner rejects.
  let attempts = 0;
  t.mock.method(keysAgreement, "has", (account: string) => {
    equal(account, id);
    if (++attempts === 1) throw new Error("agreement temporarily unavailable");
    return false;
  });
  for (const i of [0, 1]) {
    type(verses[i]);
    await act(() => keysStore.settled());
    equal(active(), i + 2);
    equal(attempts, i + 1);
  }
  const pending = await keysStore.unsent(id);
  deepStrictEqual(
    pending.filter((row) => row.chapter === 2).map((row) => row.verse),
    [1, 2],
  );
});
