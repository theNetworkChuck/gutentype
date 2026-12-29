import { deepStrictEqual, equal, ok } from "node:assert/strict";
import { test } from "node:test";
import { loadBook, Pack } from "@gutentype/content";
import {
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
  fireEvent,
  render,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { ReadChapterPage } from "./pages/ReadChapterPage.tsx";
import { readProgress } from "./progress/store.ts";

test("ISC-148, ISC-149, ISC-161: only finished Read verses change the record and the band", async (t) => {
  const pointer = Object.getOwnPropertyDescriptor(globalThis, "matchMedia");
  Object.defineProperty(globalThis, "matchMedia", {
    configurable: true,
    value: (query: string) => ({
      matches: query === "(pointer: fine)",
      addEventListener() {},
      removeEventListener() {},
    }),
  });
  t.after(async () => {
    cleanup();
    if (pointer) Object.defineProperty(globalThis, "matchMedia", pointer);
    else Reflect.deleteProperty(globalThis, "matchMedia");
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
  await waitFor(() => ok(band()?.textContent?.includes("1 more verse")));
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
  for (const ch of text) type(ch, false);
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
