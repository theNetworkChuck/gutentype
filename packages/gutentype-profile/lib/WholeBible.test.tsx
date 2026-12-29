/*
 * Profile's whole-Bible counter, Gutentype score readout, and breakdown (ISC-99, ISC-108, ISC-161, ISC-115), on the
 * page itself and on Read's own store, in the browser of a person 40 days in.
 */
import { after, afterEach, mock, test } from "node:test";
import { countBible, daysStore, useScore } from "@gutentype/challenge";
import { fortyDaysRows } from "@gutentype/challenge/lib/fixtures.ts";
import { scoreCopy } from "@gutentype/challenge/lib/score/copy.ts";
import { gutentypeProps, Pack } from "@gutentype/content";
import { IdbReadRows } from "@gutentype/read/lib/progress/local.ts";
import { readProgress } from "@gutentype/read/lib/progress/store.ts";
import { FakeIntlProvider } from "@keybr/intl";
import { type PageData, PageDataContext } from "@keybr/pages-shared";
import { FakePhoneticModel } from "@keybr/phonetic-model";
import { PhoneticModelLoader } from "@keybr/phonetic-model-loader";
import { FakeResultContext, type Result, ResultFaker } from "@keybr/result";
import { FakeSettingsContext, Settings } from "@keybr/settings";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { deepEqual, equal, isNotNull, isTrue } from "rich-assert";
import { ProfilePage } from "./ProfilePage.tsx";

const rows = fortyDaysRows();
const lessons = new ResultFaker().nextResultList(30);

async function openProfile(
  pack = Pack.BSB,
  initialResults: readonly Result[] = lessons,
) {
  const r = render(
    <FakeIntlProvider>
      <PageDataContext.Provider value={{ publicUser: {} } as PageData}>
        <FakeSettingsContext
          initialSettings={new Settings().set(gutentypeProps.pack, pack)}
        >
          <FakeResultContext initialResults={initialResults}>
            <MemoryRouter>
              <ProfilePage />
            </MemoryRouter>
          </FakeResultContext>
        </FakeSettingsContext>
      </PageDataContext.Provider>
    </FakeIntlProvider>,
  );
  await r.findByText("All time");
  await act(() => readProgress.settled());
  return r.container;
}

function counter(page: Element) {
  const all = page.querySelectorAll<HTMLElement>('[data-gt="bible-counter"]');
  equal(all.length, 1);
  const { typed, total } = all[0].dataset;
  return { typed: Number(typed), total: Number(total) };
}

function scoreReadout(page: Element) {
  const all = page.querySelectorAll<HTMLElement>('[data-gt="score"]');
  equal(all.length, 1);
  return all[0];
}

const rowsOf = (part: Element) => [
  ...part.querySelectorAll<HTMLElement>("[data-gt-book]"),
];

/** "329 of 1,533" as numbers. */
function outOf(text: string) {
  const [, typed, total] = /([\d,]+) of ([\d,]+)/.exec(text)!;
  const number = (digits: string) => Number(digits.replaceAll(",", ""));
  return { typed: number(typed), total: number(total) };
}

const sum = (parts: readonly { typed: number; total: number }[]) => ({
  typed: parts.reduce((all, { typed }) => all + typed, 0),
  total: parts.reduce((all, { total }) => all + total, 0),
});

test.before(async () => {
  PhoneticModelLoader.loader = FakePhoneticModel.loader;
  const saved = new IdbReadRows();
  await saved.clear();
  await saved.put(rows);
});

after(() => {
  daysStore.close(); // The page asks for its days again as long as it is open.
});

afterEach(() => {
  cleanup();
  mock.restoreAll();
});

test("a person who has typed no verse sees 0 out of the whole Bible, before the Learn numbers", async () => {
  const nothing = { rows: [], loading: false };
  mock.method(readProgress, "view", () => nothing);
  const page = await openProfile();
  deepEqual(counter(page), { typed: 0, total: 31_086 });
  equal(rowsOf(page).length, 0);
  const bible = page.querySelector('[data-gt="whole-bible"]')!;
  const allTime = [...page.querySelectorAll("h2")].find(
    (h) => h.textContent === "All time",
  );
  isNotNull(allTime);
  isTrue(
    (bible.compareDocumentPosition(allTime!) &
      Node.DOCUMENT_POSITION_FOLLOWING) !==
      0,
  );
});

test("the counter is the one count, broken down by testament and by all 66 books in Bible order", async () => {
  const page = await openProfile();
  const count = countBible(rows, Pack.BSB);
  equal(count.typed, 1_872);
  deepEqual(counter(page), { typed: count.typed, total: count.total });

  const parts = [...page.querySelectorAll("[data-gt-testament]")];
  deepEqual(
    parts.map((part) => part.querySelector("h3")!.textContent),
    ["Old Testament", "New Testament"],
  );
  // The books started, until the rest are asked for.
  equal(rowsOf(page).length, 9);
  for (const part of parts) {
    fireEvent.click(part.querySelector("button")!);
  }
  deepEqual(
    rowsOf(page).map(({ dataset }) => dataset.gtBook),
    Pack.BSB.info.books.map(({ id }) => id),
  );
  deepEqual(
    parts.map((part) => rowsOf(part).length),
    [39, 27],
  );
  for (const part of parts) {
    deepEqual(
      sum(rowsOf(part).map((row) => outOf(row.textContent!))),
      outOf(part.querySelector(".gt-bybook__n")!.textContent!),
    );
  }
  deepEqual(
    sum(rowsOf(page).map((row) => outOf(row.textContent!))),
    counter(page),
  );
});

test("the counter stands under its name with the strip of all 66 books, and leads the band", async () => {
  const page = await openProfile();
  const bible = page.querySelector('[data-gt="whole-bible"]')!;
  equal(bible.querySelector("h2")!.textContent, "The whole Bible");
  equal(
    bible
      .querySelector('.gt-tally [data-gt="bible-strip"]')!
      .getAttribute("aria-label"),
    "5 of 66 books finished, 4 in progress",
  );
  deepEqual(
    [...bible.querySelectorAll(".gt-bybook__n b")].map((b) => b.textContent),
    ["674", "1,198"],
  );
  isTrue(
    page
      .querySelector(".gt-band__stats")!
      .textContent!.startsWith("1,872 of 31,086 verses typed"),
  );
});

for (const [state, words] of [
  [{ loading: true }, "Counting verses"],
  [{ loading: false, failed: true }, "Not loaded"],
] as const) {
  test(`while the verses are not known, the band, the strip and the testaments say "${words}" and no number`, async () => {
    const view = { rows: [], ...state };
    mock.method(readProgress, "view", () => view);
    const page = await openProfile();
    const bible = page.querySelector('[data-gt="whole-bible"]')!;
    equal(bible.querySelectorAll('.gt-ribbon [data-state="wait"]').length, 66);
    deepEqual(
      [...bible.querySelectorAll(".gt-bybook__n")].map((n) => n.textContent),
      [words, words],
    );
    const band = page.querySelector(".gt-band__stats")!.textContent!;
    isTrue(band.startsWith(words));
    isTrue(!/\d of [\d,]+ verses/.test(band + bible.textContent));
  });
}

test("a new verse raises the counter by one at once, and a verse typed again does not", async () => {
  const page = await openProfile();
  const { typed } = counter(page);
  const verse = {
    pack: "bsb",
    book: "jude",
    chapter: 1,
    verse: 1,
    speed: 250,
    accuracy: 1,
    ts: Date.now(),
  };
  act(() => readProgress.record(verse));
  equal(counter(page).typed, typed + 1);
  act(() => readProgress.record({ ...verse, ts: verse.ts + 1 }));
  equal(counter(page).typed, typed + 1);
  act(() => readProgress.record({ ...verse, pack: "kjv" }));
  equal(counter(page).typed, typed + 1);
});

test("the total is the active translation's", async () => {
  equal(counter(await openProfile(Pack.KJV)).total, 31_102);
});

test("ISC-161, ISC-115: Profile's Bible section renders the default-size ScoreReadout from useScore() beside the counter and above the strip", async () => {
  const page = await openProfile();
  const bible = page.querySelector('[data-gt="whole-bible"]')!;
  const tally = bible.querySelector(".gt-tally")!;
  const bibleCounter = tally.querySelector<HTMLElement>(
    '[data-gt="bible-counter"]',
  );
  const score = scoreReadout(page);
  const strip = tally.querySelector<HTMLElement>('[data-gt="bible-strip"]');

  isNotNull(bibleCounter);
  isNotNull(strip);
  isTrue(tally.contains(score));
  // Default "line" size beside the counter, not the "side" variant.
  isTrue(score.classList.contains("gt-bible--line"));
  isTrue(!score.classList.contains("gt-score--side"));
  // Counter -> ScoreReadout -> BibleStrip in DOM order.
  isTrue(
    (bibleCounter!.compareDocumentPosition(score) &
      Node.DOCUMENT_POSITION_FOLLOWING) !==
      0,
  );
  isTrue(
    (score.compareDocumentPosition(strip!) &
      Node.DOCUMENT_POSITION_FOLLOWING) !==
      0,
  );

  // Driven by the one useScore() hook.
  const expected = useScore();
  equal(expected.state, "ready");
  if (expected.state === "ready") {
    equal(score.dataset.score, String(expected.score));
    isTrue(score.textContent!.includes(scoreCopy.label));
    if (expected.rank != null && expected.rank.kind === "account") {
      const link = score.querySelector<HTMLAnchorElement>("a");
      isNotNull(link);
      equal(
        link!.textContent,
        scoreCopy.place(expected.rank.place, expected.rank.ranked),
      );
      equal(link!.getAttribute("href"), "/leaderboard");
    }
  }

  // ISC-115: no levels, badges, points, or scolding in the Bible section.
  isTrue(
    !/\b(level|levels|badge|badges|point|points|missed a day|broke your streak)\b/i.test(
      bible.textContent ?? "",
    ),
  );
});

test("ISC-161: verses typed, streak minutes, and Learn results do not change Profile's score readout", async () => {
  const page = await openProfile(Pack.BSB, lessons);
  const before = scoreReadout(page).dataset.score;
  const beforeText = scoreReadout(page).textContent;

  // Typing new verses in Read's counter store does not change the score readout.
  act(() =>
    readProgress.record({
      pack: "bsb",
      book: "jude",
      chapter: 1,
      verse: 2,
      speed: 250,
      accuracy: 1,
      ts: Date.now(),
    }),
  );
  equal(scoreReadout(page).dataset.score, before);
  equal(scoreReadout(page).textContent, beforeText);

  // Adding streak minutes does not change the score readout.
  await act(() => daysStore.add(30 * 60_000));
  equal(scoreReadout(page).dataset.score, before);
  equal(scoreReadout(page).textContent, beforeText);

  // Opening Profile with zero Learn lessons shows the exact same score readout.
  cleanup();
  const noLessons = await openProfile(Pack.BSB, []);
  equal(scoreReadout(noLessons).dataset.score, before);
  equal(scoreReadout(noLessons).textContent, beforeText);
});
