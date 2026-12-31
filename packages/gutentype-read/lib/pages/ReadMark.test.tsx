/*
 * A chapter typed for accuracy or for speed (ISC-203, Read's half): the mark in view, each verse and the chapter
 * against it, and nothing of it on a key press (ISC-207).
 */
import { afterEach, beforeEach, test } from "node:test";
import { loadBook, Pack, readChapterPath } from "@gutentype/content";
import { keptStore, keysStore, type Mark } from "@gutentype/engine";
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
import {
  deepEqual,
  equal,
  includes,
  isFalse,
  isNotNull,
  isNull,
  isTrue,
} from "rich-assert";
import { markText } from "../copy.ts";
import { IdbReadRows } from "../progress/local.ts";
import { readProgress } from "../progress/store.ts";
import { ReadChapterPage } from "./ReadChapterPage.tsx";

const jude = (await loadBook(Pack.BSB, "jude")).chapters[0];

let saved: typeof fetch;
beforeEach(async () => {
  saved = globalThis.fetch;
  globalThis.fetch = async () => new Response(null, { status: 204 });
  await new IdbReadRows().clear();
  for (const { id } of Pack.ALL) await readProgress.load(id);
  keptStore.forget(null);
});
afterEach(async () => {
  cleanup();
  await readProgress.settled();
  await keysStore.settled();
  keptStore.forget(null);
  globalThis.fetch = saved;
});
test.after(async () => {
  await new IdbReadRows().clear();
});

/** Verses of Jude typed before, each with a speed and an accuracy. */
let day = 1;
const typed = (rows: readonly (readonly [wpm: number, right: number])[]) => {
  day++; // The store keeps the newest row of a verse, so each test types on a later day.
  rows.forEach(([wpm, accuracy], i) => {
    readProgress.record({
      ...{ pack: "bsb", book: "jude", chapter: 1, verse: i + 1 },
      ...{ speed: wpm * 5, accuracy, ts: Date.UTC(2026, 11, day, 12, i) },
    });
  });
};

async function open() {
  const r = render(
    <FakeIntlProvider>
      <FakeSettingsContext>
        <MemoryRouter initialEntries={[readChapterPath("jude", 1)]}>
          <Routes>
            <Route path="/read/:book/:chapter" element={<ReadChapterPage />} />
          </Routes>
        </MemoryRouter>
      </FakeSettingsContext>
    </FakeIntlProvider>,
  );
  const box = await r.findByRole("textbox", { name: "Verse" });
  const bar = r.container.querySelector<HTMLElement>('[data-gt="read-mark"]')!;
  const press = async (name: string) => {
    fireEvent.click(r.getByRole("button", { name }));
    await waitFor(() => {
      equal(
        r.getByRole("button", { name }).getAttribute("aria-pressed"),
        "true",
      );
    });
  };
  const met = () =>
    [...r.container.querySelectorAll('[data-gt="mark-met"]')].map((e) => [
      e.textContent,
      e.querySelector("[data-sym]")!.getAttribute("data-sym"),
    ]);
  return { ...r, box, bar, press, met };
}

let clock = 1000;
function type(box: Element, text: string): void {
  for (const char of text) {
    clock += 100;
    const event = new InputEvent("input", {
      inputType: "insertText",
      data: char,
    });
    Object.defineProperty(event, "timeStamp", { value: clock });
    act(() => {
      fireEvent(box, event);
    });
  }
}

test("ISC-203: the chapter is offered for accuracy or for speed, and none is chosen for anyone", async () => {
  typed([[80, 1]]);
  const { bar, met, getByRole, container } = await open();
  includes(bar.textContent!, markText.none);
  for (const name of ["Accuracy", "Speed"]) {
    equal(getByRole("button", { name }).getAttribute("aria-pressed"), "false");
  }
  deepEqual(met(), []);
  includes(
    container.querySelector("[data-gt-active-verse]")!.textContent!,
    "1 of 25 verses typed",
  );
});

test("ISC-203: the switch chooses the mark, each finished verse meets it or not in words, and the browser keeps it", async () => {
  typed([
    [80, 0.98],
    [90, 0.9794],
    [70, 0.9796],
  ]);
  const page = await open();
  await page.press("Accuracy");
  equal(
    page.bar.querySelector("p")!.textContent,
    "For accuracy: 98% right or better",
  );
  // By the number the page shows: 97.96% is shown as 98.0%.
  deepEqual(page.met(), [
    ["mark met", "tick"],
    ["mark not met", "ring"],
    ["mark met", "tick"],
  ]);
  includes(
    page.container.querySelector("[data-gt-active-verse]")!.textContent!,
    "98.0% so far",
  );
  cleanup();
  // Opened again, and then with a speed in place of the accuracy.
  const again = await open();
  includes(again.bar.textContent!, "98% right or better");
  equal(again.met().length, 3);
  const fast: Mark = { lever: "speed", at: 400, above: true };
  act(() => {
    keptStore.chooseMark(null, fast);
  });
  equal(
    again.bar.querySelector("p")!.textContent,
    "For speed: faster than 80.0",
  );
  deepEqual(
    again.met().map(([words]) => words),
    ["mark not met", "mark met", "mark not met"],
  );
  includes(
    again.container.querySelector("[data-gt-active-verse]")!.textContent!,
    "80.0 so far",
  );
  await again.press("Speed");
  equal(keptStore.mark(null)!.lever, "speed");
});

test("ISC-207: a key press draws nothing of the mark, and the switch leaves the typing where it is", async () => {
  typed([[80, 0.9]]);
  const { bar, box, container, press } = await open();
  await press("Accuracy");
  isFalse(fireEvent.mouseDown(bar.querySelector("button")!));
  let changes = 0;
  const watch = new MutationObserver((records) => {
    changes += records.length;
  });
  const all = { subtree: true, childList: true, attributes: true };
  watch.observe(bar, { ...all, characterData: true });
  for (const e of container.querySelectorAll("[data-gt-verse]")) {
    watch.observe(e, { ...all, characterData: true });
  }
  type(box, jude[1].slice(0, 20));
  changes += watch.takeRecords().length;
  watch.disconnect();
  equal(changes, 0);
});

test("ISC-203: the chapter's result says whether it made the mark, and Read has no timer and no scolding", async () => {
  typed(jude.slice(0, -1).map(() => [80, 0.95] as const));
  const { box, container, press } = await open();
  await press("Accuracy");
  type(box, jude.at(-1)!);
  const line = await waitFor(() => {
    const e = container.querySelector('[data-gt="chapter-mark"]');
    isNotNull(e);
    return e!;
  });
  equal(
    line.textContent,
    "For accuracy: 98% right or betterdid not make it, at 95.2% of keys right",
  );
  isNotNull(line.querySelector('[data-sym="ring"]'));
  isTrue(line.closest('[data-gt="chapter-result"]') != null);
  isNull(container.querySelector('[data-gt="read-mark"]'));
  act(() => {
    keptStore.chooseMark(null, {
      ...{ lever: "speed", at: 70 * 5, above: true },
    });
  });
  includes(
    container.querySelector('[data-gt="chapter-mark"]')!.textContent!,
    "For speed: faster than 70.0 words a minutemade it, at ",
  );
  isTrue(
    /, at \d+\.\d words a minute$/.test(
      container.querySelector('[data-gt="chapter-mark"]')!.textContent!,
    ),
  );
  isNotNull(
    container.querySelector('[data-gt="chapter-mark"] [data-sym="tick"]'),
  );
  includes(container.textContent!, "No timer");
  isFalse(
    /fail|bad|try harder|too slow|\d:\d\d(?!\d)/i.test(
      [
        ...container.querySelectorAll(
          '[data-gt="chapter-mark"], [data-gt="mark-met"]',
        ),
      ]
        .map((e) => e.textContent)
        .join(" "),
    ),
  );
});

test("ISC-203: a mark of either lever reads as it is judged", () => {
  const say = (lever: Mark["lever"], at: number, above: boolean) =>
    markText.at({ lever, at, above });
  equal(say("accuracy", 0.985, false), "98.5% right or better");
  equal(say("accuracy", 0.98, true), "more than 98% right");
  equal(say("speed", 486.5, true), "faster than 97.3");
  equal(say("speed", 455, false), "91.0 or faster");
  includes(say("speed", 0, true), "any speed");
});
