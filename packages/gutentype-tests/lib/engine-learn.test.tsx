/*
 * Learn past the letters, as a person sees and uses it: which screen it opens on (ISC-156, ISC-157), and the coach's
 * note with the four rows that open one at a time (ISC-184).
 */
import "./swapped.ts";
import "./read-lane.ts"; // A page to render on.
import { after, afterEach, mock, test } from "node:test";
import { loadBook, Pack } from "@gutentype/content";
import {
  type KeysSnapshot,
  keysStore,
  makeTypist,
  type TypedVerse,
} from "@gutentype/engine";
import { lettersUnlocked } from "@gutentype/lesson";
import { englishModel } from "@gutentype/tools/lib/learn-model.ts";
import {
  fixedTypist,
  scriptureLesson,
  simulate,
} from "@gutentype/tools/lib/learn-sim.ts";
import { FakeIntlProvider } from "@keybr/intl";
import { lessonProps, LessonType } from "@keybr/lesson";
import { type PageData, PageDataContext } from "@keybr/pages-shared";
import { PhoneticModelLoader } from "@keybr/phonetic-model-loader";
import {
  makeKeyStatsMap,
  type Result,
  ResultContext,
  useResults,
} from "@keybr/result";
import { FakeSettingsContext, Settings } from "@keybr/settings";
import { type ReactNode, useMemo, useState } from "react";
import {
  deepEqual,
  equal,
  isFalse,
  isNotNull,
  isNull,
  isTrue,
} from "rich-assert";
import { typeSlower } from "./engine-handoff-helpers.ts";

const { act, cleanup, fireEvent, render, waitFor } =
  await import("@testing-library/react");
const { MemoryRouter, useLocation } = await import("react-router");
const { LearnView } = await import("@gutentype/pages");
const { LearnScreen } =
  await import("@gutentype/pages/lib/learn/LearnScreen.tsx");

PhoneticModelLoader.loader = async () => englishModel();
const layout = document.createElement("div");
layout.id = "root";
document.body.append(layout);

afterEach(() => {
  cleanup();
  mock.restoreAll();
});
after(() => layout.remove());

const john = (await loadBook(Pack.BSB, "john")).chapters
  .slice(0, 5)
  .flatMap((verses, c) =>
    verses.map((text, v) => ({
      book: "john",
      chapter: c + 1,
      verse: v + 1,
      text,
    })),
  )
  .filter(({ text }) => text !== "");

const typedInRead = (wpm: number, count = john.length): TypedVerse[] => {
  const typist = makeTypist({ seed: 3, wpm });
  return Array.from({ length: count }, (_, i) => {
    const { text, ...ref } = john[i % john.length];
    return typist.verse(
      { pack: "bsb", ...ref },
      text,
      Date.now() - (count - i) * 60_000,
    );
  });
};

/** The browser's record of Read, whatever is behind the store. */
function withRecords(records: readonly TypedVerse[]): void {
  const snapshot: KeysSnapshot = {
    owner: null,
    records,
    pending: false,
    temporary: false,
  };
  mock.method(keysStore, "load", async () => {});
  mock.method(keysStore, "setOwner", async () => {});
  mock.method(keysStore, "getSnapshot", () => snapshot);
}

const signedOut: PageData = {
  base: "/",
  locale: "en",
  user: null,
  publicUser: { id: null, name: "Anonymous", imageUrl: null },
  settings: null,
};

function Results({
  kept,
  children,
}: {
  readonly kept: Result[];
  readonly children: ReactNode;
}) {
  const [results, setResults] = useState<readonly Result[]>([]);
  const value = useMemo(
    () => ({
      results,
      appendResults: (more: readonly Result[]) => {
        kept.push(...more);
        setResults([...results, ...more]);
      },
      clearResults: () => {},
    }),
    [results, kept],
  );
  return (
    <ResultContext.Provider value={value}>{children}</ResultContext.Provider>
  );
}

function App({
  path = "/learn",
  settings = new Settings(),
  kept = [],
  children,
}: {
  readonly path?: string;
  readonly settings?: Settings;
  readonly kept?: Result[];
  readonly children: ReactNode;
}) {
  return (
    <PageDataContext.Provider value={signedOut}>
      <FakeIntlProvider>
        <FakeSettingsContext initialSettings={settings}>
          <MemoryRouter initialEntries={[path]}>
            <Results kept={kept}>{children}</Results>
          </MemoryRouter>
        </FakeSettingsContext>
      </FakeIntlProvider>
    </PageDataContext.Provider>
  );
}

const learn = <LearnView practice={<LearnScreen />} />;
const part = (name: string) => document.querySelector(`[data-gt="${name}"]`);
/**
 * Learn past the letters is drawn at once and filled in once the verses are read. This is the page with everything on
 * it: the note has its numbers, and no part says that it is still reading. The time is only how long a busy computer may
 * take.
 */
const settled = () =>
  waitFor(
    () => {
      isNotNull(part("learn-coach"));
      isTrue(part("coach-note")!.textContent!.includes("words a minute"));
      isFalse(document.body.textContent!.includes("Reading your verses"));
    },
    { timeout: 30_000 },
  );

test("ISC-156: a new person opens Keybr's lesson, with the line, the button and the score as before", async () => {
  withRecords([]);
  const r = render(<App>{learn}</App>);
  isNotNull(await r.findByText("Lesson score"));
  isNotNull(r.queryByRole("button", { name: "Start typing" }));
  isNotNull(part("phone-note"));
  isNotNull(part("score"));
  isNull(part("learn-coach"));
});

test("ISC-156: slower verses typed after the hand-off leave the person on the coach's page", async () => {
  withRecords([]);
  const settings = new Settings().set(lessonProps.guided.recoverKeys, true);
  const strict = await scriptureLesson(Pack.BSB, settings);
  const { results } = simulate(strict, fixedTypist);
  const slower = typeSlower(strict, john.slice(0, 20), results);
  const locked = makeKeyStatsMap(strict.letters, [...results, ...slower]);
  isFalse(lettersUnlocked(strict.update(locked)));

  let append: (results: readonly Result[]) => void;
  const Person = () => {
    append = useResults().appendResults;
    return learn;
  };
  const r = render(
    <App settings={settings}>
      <Person />
    </App>,
  );
  isNotNull(await r.findByText("Lesson score"));
  // One result short of the last letter the person is on Keybr's lesson still.
  act(() => append(results.slice(0, -1)));
  isNull(part("learn-coach"));
  isNotNull(r.queryByText("Lesson score"));
  act(() => append(results.slice(-1)));
  isNotNull(part("learn-coach"));
  for (const result of slower) {
    act(() => append([result]));
    isNotNull(part("learn-coach"));
    isNull(r.queryByText("Lesson score"));
  }
});

test("ISC-157: a Read record at the target speed on every letter opens the coach", async () => {
  withRecords(typedInRead(60));
  const r = render(<App>{learn}</App>);
  await settled();
  equal(r.getAllByRole("heading", { name: "Learn", level: 1 }).length, 1);
  isNull(document.querySelector("textarea"));
  isNull(r.queryByRole("button", { name: "Start typing" }));
  isNull(part("phone-note"));
});

test("a person's own text stays Keybr's screen, past the letters too", async () => {
  withRecords(typedInRead(60));
  const settings = new Settings()
    .set(lessonProps.type, LessonType.CUSTOM)
    .set(lessonProps.customText.content, "a text of my own");
  const r = render(<App settings={settings}>{learn}</App>);
  isNotNull(await r.findByText("Lesson score"));
  isNull(part("learn-coach"));
});

const rowOf = (row: string) =>
  document.querySelector<HTMLDetailsElement>(`details[data-row="${row}"]`)!;
const openRows = () =>
  [...document.querySelectorAll<HTMLDetailsElement>("details[data-row]")]
    .filter(({ open }) => open)
    .map(({ dataset }) => dataset.row);
const press = (row: string) => {
  act(() => {
    fireEvent.click(rowOf(row).querySelector("summary")!);
  });
};
function Address() {
  const { search, hash } = useLocation();
  return <output data-gt="address">{search + hash}</output>;
}

test("ISC-184: past the letters Learn is the note, then the four rows in order, all of them closed", async () => {
  withRecords(typedInRead(60));
  const r = render(<App>{learn}</App>);
  await settled();
  deepEqual(
    r.getAllByRole("heading", { level: 2 }).map((e) => e.textContent),
    [
      "How you’re doing",
      "How you’re improving",
      "What to work on",
      "Ways to improve",
    ],
  );
  deepEqual(openRows(), []);
  const note = part("coach-note")!;
  isTrue(
    Boolean(
      note.compareDocumentPosition(part("coach-rows")!) &
      Node.DOCUMENT_POSITION_FOLLOWING,
    ),
  );
  const glance = part("learn-glance")!;
  isTrue(glance.contains(note));
  isNotNull(glance.querySelector('[data-gt="score"]'));
  const buttons = glance.querySelectorAll("a.gt-btn");
  equal(buttons.length, 1);
  isTrue(buttons[0].getAttribute("href")!.startsWith("/read"));
  const keys = part("keys-line")!;
  isTrue(
    Boolean(
      part("coach-rows")!.compareDocumentPosition(keys) &
      Node.DOCUMENT_POSITION_FOLLOWING,
    ),
  );
  equal(keys.id, "keys");
  isNotNull(r.queryByRole("button", { name: "Learn settings" }));
});

test("ISC-184: one row is open at a time, and the address says which", async () => {
  withRecords(typedInRead(60));
  render(
    <App path="/learn?a=1">
      {learn}
      <Address />
    </App>,
  );
  await settled();
  equal(rowOf("work").children.length, 1); // Nothing inside is worked out before it is open.
  press("work");
  deepEqual(openRows(), ["work"]);
  equal(rowOf("work").children.length, 2);
  equal(part("address")!.textContent, "?a=1#work");
  press("now");
  deepEqual(openRows(), ["now"]);
  equal(rowOf("work").children.length, 1);
  equal(part("address")!.textContent, "?a=1#now");
  press("now");
  deepEqual(openRows(), []);
  equal(part("address")!.textContent, "?a=1");
});

test("a link to a row opens it and brings it into view, and a press on a row does not move the page", async (t) => {
  withRecords(typedInRead(60));
  const shown: string[] = [];
  // jsdom has none.
  t.after(() => Reflect.deleteProperty(Element.prototype, "scrollIntoView"));
  Element.prototype.scrollIntoView = function (this: Element) {
    shown.push(this.id);
  };
  render(<App path="/learn#ways">{learn}</App>);
  await settled();
  deepEqual(openRows(), ["ways"]);
  deepEqual(shown, ["ways"]);
  press("chart");
  deepEqual(openRows(), ["chart"]);
  deepEqual(shown, ["ways"]);
});

test("the address of a lesson that was on Learn once shows the coach, and nothing of the old page is left", async () => {
  withRecords(typedInRead(60));
  render(<App path="/learn?lesson=letter:b">{learn}</App>);
  await settled();
  for (const row of ["now", "chart", "work", "ways"]) {
    press(row);
    await settled();
    deepEqual(openRows(), [row]);
    isFalse(
      /too early to say|at 200|week by week|weak spot|back on the list/i.test(
        document.body.textContent!,
      ),
    );
  }
  isNull(document.querySelector("textarea"));
});

test("ISC-223: past the letters a button opens Keybr's lessons, and another leads back to the coach", async () => {
  withRecords(typedInRead(60));
  const r = render(<App>{learn}</App>);
  await settled();
  act(() => {
    fireEvent.click(
      r.getByRole("button", { name: "Practice from the first letters" }),
    );
  });
  isNotNull(await r.findByText("Lesson score"));
  isNull(part("learn-coach"));
  isNotNull(r.queryByRole("button", { name: "Start typing" }));
  act(() => {
    fireEvent.click(r.getByRole("button", { name: "Back to the coach" }));
  });
  await settled();
  isNull(r.queryByText("Lesson score"));
});
