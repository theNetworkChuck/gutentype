import { afterEach, test } from "node:test";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { deepEqual, equal, isNull, isTrue } from "rich-assert";
import { ChaptersTable } from "./ChaptersTable.tsx";
import { now, trueChapters, typedHistory } from "./coach-truth.test-helper.ts";
import { chapterText, dayText, percentText, speedText } from "./format.ts";

afterEach(cleanup);

test("ISC-187: every finished chapter, newest first, with its date, speed, accuracy and missed keys", async () => {
  const chapters = trueChapters(await typedHistory(530));
  isTrue(chapters.length > 10);
  const { container } = render(
    <ChaptersTable chapters={chapters} today={now} />,
  );
  const summary = container.querySelector("summary")!;
  equal(summary.textContent, "Every chapter in numbers");
  isNull(container.querySelector("table"));
  fireEvent.click(summary);
  const texts = (selector: string, from: ParentNode = container) =>
    [...from.querySelectorAll(selector)].map(({ textContent }) => textContent);
  deepEqual(texts("thead th"), [
    "Chapter",
    "Finished",
    "Words a minute",
    "Keys right",
    "Missed keys",
  ]);
  const rows = [...container.querySelectorAll("tbody tr")];
  deepEqual(
    rows.map((row) => texts("th, td", row)),
    [...chapters]
      .sort((a, b) => b.finishedAt - a.finishedAt)
      .map((chapter) => [
        chapterText(chapter),
        dayText(chapter.finishedAt, now),
        speedText(chapter.speed),
        percentText(chapter.accuracy),
        String(chapter.missed),
      ]),
  );
  fireEvent.click(summary);
  isNull(container.querySelector("table"));
});

test("ISC-187: missed keys nobody recorded are said to be not known, never 0", async () => {
  const [chapter] = trueChapters(await typedHistory(99));
  const { container } = render(
    <ChaptersTable chapters={[{ ...chapter, missed: null }]} today={now} />,
  );
  fireEvent.click(container.querySelector("summary")!);
  equal(container.querySelector("td:last-child")!.textContent, "not known");
});

test("ISC-187: no table before the first finished chapter", () => {
  const { container } = render(<ChaptersTable chapters={[]} today={now} />);
  equal(container.innerHTML, "");
});
