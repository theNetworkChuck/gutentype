// ISC-53: no Learn lesson contains a word from the pack's reviewed blocklist, and no lesson places a flagged word
// next to a divine name: 100,000 generated lessons per pack, zero hits.
import { test } from "node:test";
import {
  loadBook,
  loadLearn,
  loadVerseIndex,
  loadWords,
  Pack,
} from "@gutentype/content";
import {
  lesson,
  type Spot,
  spotId,
  spotName,
  type WeakSpot,
} from "@gutentype/engine";
import {
  blocklist,
  divineNames,
} from "@gutentype/tools/lib/learn-blocklist.ts";
import { LCG } from "@keybr/rand";
import { makeKeyStatsMap } from "@keybr/result";
import { Settings } from "@keybr/settings";
import { equal, isTrue } from "rich-assert";

// The standalone ISC-53 command preloads only the server. Register the asset
// loader before linking Keybr's lessons (which also import book covers).
const bundler = "@keybr/test-env-bundler";
await import(bundler);
const { scriptureLesson } = await import("@gutentype/tools/lib/learn-sim.ts");
const { lessonProps } = await import("@keybr/lesson");
const { lessonWords, stageStats } = await import("./learn-helpers.ts");

const reasons = new Map(blocklist.map(([w, why]) => [w, why]));

const seeds: Spot[] = [
  ...[..."abcdefghijklmnopqrstuvwxyz"].map((value) => ({
    level: "letter" as const,
    value,
  })),
  ...["and", "the", "day", "light", "lord", "king's"].map((value) => ({
    level: "word" as const,
    value,
  })),
  { level: "pattern", value: "word-start" },
  { level: "pattern", value: "after-comma" },
  { level: "pattern", value: "after-period" },
  { level: "pattern", value: "quote-marks" },
  { level: "pattern", value: "last-third" },
  ...["capitals", "punctuation", ",", ".", "?", "A"].map((value) => ({
    level: "symbol" as const,
    value,
  })),
];

function openSpot(spot: Spot): WeakSpot {
  const now = { speed: 150, missRate: 0.1, samples: 40 };
  return {
    spot,
    name: spotName(spot),
    then: now,
    now,
    average: { speed: 250, missRate: 0.02, samples: 600 },
    closed: false,
    closedAt: null,
  };
}

// Count from the original text, independently of the index and its ranking.
function count(text: string, spot: Spot): number {
  const { level, value } = spot;
  if (level === "word" || (level === "pattern" && value === "word-start")) {
    const words =
      text
        .toLowerCase()
        .replaceAll("’", "'")
        .match(/[a-z]+(?:'[a-z]+)*/g) ?? [];
    return level === "word"
      ? words.filter((w) => w === value).length
      : words.length;
  }
  if (level === "letter") return text.toLowerCase().split(value).length - 1;
  if (level === "symbol") {
    if (value === "capitals") return text.match(/[A-Z]/g)?.length ?? 0;
    if (value === "punctuation") return text.match(/\p{P}/gu)?.length ?? 0;
    return text.split(value).length - 1;
  }
  switch (value) {
    case "after-comma":
      return text.slice(0, -1).split(",").length - 1;
    case "after-period":
      return text.match(/\.[\s"'“”‘’]*[A-Z]/g)?.length ?? 0;
    case "quote-marks":
      return (
        text.replaceAll(/(?<=[a-z])['’](?=[a-z])/gi, "").match(/["'“”‘’]/g)
          ?.length ?? 0
      );
    case "last-third":
      return text.length >= 120 ? Math.ceil(text.length / 3) : 0;
    default:
      throw new Error(spotId(spot));
  }
}

test("every blocklist entry carries a one-line reason, no duplicates", () => {
  equal(reasons.size, blocklist.length);
  for (const [w, why] of blocklist) {
    isTrue(/^[a-z]+$/.test(w), w);
    isTrue(why.length > 3 && !why.includes("\n"), w);
  }
});

for (const pack of [Pack.BSB, Pack.KJV]) {
  test(`${pack.id}: ISC-153, 100 four-verse lessons per spot are at least 1.2 times as dense as the entire pack`, async () => {
    const index = await loadVerseIndex(pack);
    equal(index.pack, pack.id);
    equal(await loadVerseIndex(pack), index);
    const books = new Map(
      await Promise.all(
        pack.info.books.map(
          async ({ id }) => [id, await loadBook(pack, id)] as const,
        ),
      ),
    );
    for (const { book, chapter, verse, text } of index.verses) {
      isTrue(text.length > 0);
      equal(books.get(book)?.chapters[chapter - 1]?.[verse - 1], text);
    }
    for (const postings of Object.values(index.bySpot)) {
      isTrue(postings.length >= 4);
      const texts = new Set<string>();
      for (const [i, hits] of postings) {
        isTrue(Number.isInteger(hits) && hits > 0);
        texts.add(index.verses[i].text);
      }
      equal(texts.size, postings.length);
    }
    const all = [...books.values()].flatMap((book) => book.chapters.flat());
    const size = all.reduce((n, text) => n + [...text].length, 0);
    const random = LCG(153);
    let minimum = Infinity;
    for (const spot of seeds) {
      const id = spotId(spot);
      const baseline = all.reduce((n, text) => n + count(text, spot), 0) / size;
      isTrue(baseline > 0 && index.bySpot[id]?.length >= 4, id);
      for (const [i, hits] of index.bySpot[id]) {
        equal(count(index.verses[i].text, spot), hits, id);
      }
      const weak = openSpot(spot);
      for (let n = 0; n < 100; n++) {
        const next = lesson(index, weak, random)!;
        equal(next.pack, pack.id);
        equal(next.spot, weak);
        isTrue(next.reason.includes(weak.name));
        equal(next.verses.length, 4);
        equal(new Set(next.verses.map((v) => v.text)).size, 4);
        let hits = 0;
        let keys = 3; // Even charging one space between verses.
        for (const { book, chapter, verse, text } of next.verses) {
          equal(books.get(book)?.chapters[chapter - 1]?.[verse - 1], text);
          const occurrences = count(text, spot);
          isTrue(occurrences > 0, id);
          hits += occurrences;
          keys += [...text].length;
        }
        const density = hits / keys / baseline;
        isTrue(density >= 1.2, `${id} at ${density}`);
        minimum = Math.min(minimum, density);
      }
    }
    console.log(
      pack.id,
      seeds.length,
      "spots, minimum density multiple",
      minimum,
    );
  });

  test(`${pack.id}: ISC-53, the whole index and 100,000 engine lessons keep banned words out and divine names inside their verse`, async () => {
    const index = await loadVerseIndex(pack);
    const names = new Set(divineNames);
    const safe = new Set<string>();
    let seen = 0;
    for (const { text } of index.verses) {
      const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
      isTrue(words.length > 0);
      isTrue(!names.has(words[0]!) && !names.has(words.at(-1)!));
      for (const word of words) isTrue(!reasons.has(word), word);
      safe.add(text);
    }
    const spots = seeds.map(openSpot);
    const rng = LCG(53);
    for (let i = 0; i < 100_000; i++) {
      const next = lesson(index, spots[i % spots.length], rng)!;
      equal(next.verses.length, 4);
      for (const { text } of next.verses) {
        isTrue(safe.has(text));
        if (/\b(?:god|lord)\b/i.test(text)) seen++;
      }
    }
    isTrue(seen > 0);
  });

  test(`${pack.id}: learn.json carries the reviewed blocklist and divine names for this pack`, async () => {
    const learn = await loadLearn(pack);
    const words = new Set((await loadWords(pack)).map(([w]) => w));
    const expected = blocklist
      .map(([w]) => w)
      .filter((w) => words.has(w))
      .sort();
    equal(learn.blocklist.join(" "), expected.join(" "));
    isTrue(learn.blocklist.length >= 40, `${learn.blocklist.length} entries`);
    for (const w of learn.blocklist) isTrue(reasons.has(w), w);
    equal(
      learn.divineNames.join(" "),
      divineNames
        .filter((w) => words.has(w))
        .sort()
        .join(" "),
    );
    for (const w of ["god", "lord", "jesus", "christ"])
      isTrue(learn.divineNames.includes(w), w);
    if (pack === Pack.KJV)
      for (const w of ["ass", "piss", "pisseth", "whore", "bastard"])
        isTrue(learn.blocklist.includes(w), w);
    if (pack === Pack.BSB)
      for (const w of ["prostitute", "sexual"])
        isTrue(learn.blocklist.includes(w), w);
    const blocked = new Set(learn.blocklist);
    const divine = new Set(learn.divineNames);
    for (const f of learn.fragments) {
      isTrue(!f.some((w) => blocked.has(w)), f.join(" "));
      isTrue(!divine.has(f[0]) && !divine.has(f.at(-1)!), f.join(" "));
    }
  });

  test(`${pack.id}: 100,000 lessons, no blocklisted word, no flagged word beside a divine name`, async () => {
    const learn = await loadLearn(pack);
    const blocked = new Set(learn.blocklist);
    const divine = new Set(learn.divineNames);
    // Every three-word window around a divine name that a verse fragment holds.
    const trigrams = new Set<string>();
    for (const f of learn.fragments)
      for (let i = 1; i + 1 < f.length; i++)
        if (divine.has(f[i])) trigrams.add(f.slice(i - 1, i + 2).join(" "));
    const lessons = [
      await scriptureLesson(pack),
      await scriptureLesson(
        pack,
        new Settings()
          .set(lessonProps.punctuators, 1)
          .set(lessonProps.capitals, 1)
          .set(lessonProps.repeatWords, 2),
      ),
    ];
    const rng = LCG(53);
    let n = 0;
    let blockedHits = 0;
    let divineHits = 0;
    let divineSeen = 0;
    while (n < 100_000) {
      for (const lesson of lessons) {
        for (let k = 5; k <= lesson.letters.length && n < 100_000; k++) {
          const keys = lesson.update(
            k === 5
              ? makeKeyStatsMap(lesson.letters, [])
              : stageStats(lesson, k),
          );
          for (let i = 0; i < 50 && n < 100_000; i++, n++) {
            const ws = lessonWords(String(lesson.generate(keys, rng)));
            ws.forEach((w, j) => {
              if (blocked.has(w)) blockedHits++;
              if (divine.has(w)) {
                divineSeen++;
                const prev = ws[j - 1];
                const next = ws[j + 1];
                if (
                  prev == null ||
                  next == null ||
                  blocked.has(prev) ||
                  blocked.has(next) ||
                  !trigrams.has(`${prev} ${w} ${next}`)
                ) {
                  divineHits++;
                }
              }
            });
          }
        }
      }
    }
    equal(n, 100_000);
    equal(blockedHits, 0);
    equal(divineHits, 0);
    isTrue(divineSeen > 0, "divine names do appear, inside their verses");
  });
}
