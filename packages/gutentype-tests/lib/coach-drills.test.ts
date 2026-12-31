// ISC-197: a drill is the person's own Read typing and the real text of one translation. No drill holds a blocklisted
// word or a flagged word beside a divine name (ISC-53 holds for drills), by the lists the beginner's lessons use.
import { deepEqual, equal, notEqual, ok } from "node:assert/strict";
import { test } from "node:test";
import { loadBook, loadLearn, loadWords, Pack } from "@gutentype/content";
import {
  costlyWords,
  type Drill,
  type DrillBlocklist,
  type DrillRequest,
  type History,
  historyOf,
  type HistoryRow,
  holdsStop,
  makeDrill,
  type Spot,
  spotPlaces,
  type TypedVerse,
  typeHistory,
  typingsIn,
  type VerseDrill,
  type VerseFacts,
  type VerseLocation,
  verseNumbers,
  type WordDrill,
} from "@gutentype/engine";
import {
  blocklist,
  divineNames,
} from "@gutentype/tools/lib/learn-blocklist.ts";
import { LCG } from "@keybr/rand";
import { makeKeyStatsMap } from "@keybr/result";
import { Settings } from "@keybr/settings";

// The command of ISC-53 preloads only the server. Register the asset loader before linking Keybr's lessons, which also
// import book covers.
const bundler = "@keybr/test-env-bundler";
await import(bundler);
const { scriptureLesson } = await import("@gutentype/tools/lib/learn-sim.ts");
const { lessonProps } = await import("@keybr/lesson");
const { lessonWords, stageStats } = await import("./learn-helpers.ts");

const reasons = new Map(blocklist);

const until = Date.UTC(2026, 11, 30, 18);
const at = ({ pack, book, chapter, verse }: VerseLocation) =>
  `${pack} ${book} ${chapter}:${verse}`;
type Verse = VerseLocation & { readonly text: string };

async function versesOf(pack: Pack, book: string): Promise<Verse[]> {
  const { chapters } = await loadBook(pack, book);
  return chapters.flatMap((texts, c) =>
    texts
      .map((text, v) => ({
        ...{ pack: pack.id, book, chapter: c + 1, verse: v + 1 },
        text,
      }))
      .filter(({ text }) => text !== ""),
  );
}

/** A Bible of these verses only: what a drill can be checked against, and where the engine asks for a text. */
function bibleOf(verses: readonly Verse[]) {
  const texts = new Map(verses.map((verse) => [at(verse), verse.text]));
  const facts: VerseFacts = {
    versesIn: () => 0,
    textOf: (verse) => texts.get(at(verse)) ?? null,
  };
  return { texts, facts };
}

const listsOf = async (pack: Pack): Promise<DrillBlocklist> => ({
  pack: pack.id,
  ...(await loadLearn(pack)),
});

const wordsOf = (text: string): string[] =>
  text.toLowerCase().match(/[a-z]+/g) ?? [];

const spots: readonly Spot[] = [
  ...["a", "e", "q", "v", "z"].map((value) => ({
    level: "letter" as const,
    value,
  })),
  ...["the", "lord", "people", "went"].map((value) => ({
    level: "word" as const,
    value,
  })),
  ...["capitals", "punctuation", ",", "."].map((value) => ({
    level: "symbol" as const,
    value,
  })),
  { level: "pattern", value: "word-start" },
  { level: "pattern", value: "after-comma" },
  { level: "pattern", value: "after-period" },
  { level: "pattern", value: "quote-marks" },
  { level: "pattern", value: "last-third" },
];
const requests: readonly DrillRequest[] = [
  { kind: "clean" },
  { kind: "fast" },
  ...spots.map((spot) => ({ kind: "spot" as const, spot })),
];

const isWords = (drill: Drill): drill is WordDrill =>
  drill.kind === "words" || drill.kind === "spot";

/** What every drill is held to, whatever was asked for. */
function check(
  drill: Drill,
  { typings }: History,
  { pack, blocklist, divineNames }: DrillBlocklist,
  texts: ReadonlyMap<string, string>,
) {
  const typed = new Set(typings.map(at));
  const blocked = new Set(blocklist);
  const divine = new Set(divineNames);
  const parts = isWords(drill)
    ? drill.items.map((item) => ({ ...item, text: item.phrase.text }))
    : [drill];
  ok(parts.length >= 1 && parts.length <= 5);
  for (const part of parts) {
    equal(part.pack, pack);
    ok(typed.has(at(part)), `${at(part)} was never typed`);
    const verse = texts.get(at(part))!;
    const words = wordsOf(part.text);
    ok(!words.some((word) => blocked.has(word)), part.text);
    ok(part.before.speed > 0 && Number.isFinite(part.before.speed));
    if (!isWords(drill)) {
      equal(part.text, verse, "a verse drill is that whole verse");
      continue;
    }
    // A run of whole words of the verse, and the marked part where it says it is.
    ok(` ${verse} `.includes(` ${part.text} `), part.text);
    ok(!divine.has(words[0]) && !divine.has(words.at(-1)!), part.text);
  }
  if (!isWords(drill)) return;
  for (const { word, phrase } of drill.items) {
    const [start, end] = phrase.mark;
    equal([...phrase.text].slice(start, end).join(""), word);
    ok(end > start && end <= [...phrase.text].length);
  }
  const phrases = drill.items.map(({ phrase }) => phrase.text);
  equal(new Set(phrases).size, phrases.length, "no phrase twice in a round");
}

test("ISC-53: every blocklist entry carries a one-line reason, no duplicates", () => {
  equal(reasons.size, blocklist.length);
  for (const [word, why] of blocklist) {
    ok(/^[a-z]+$/.test(word), word);
    ok(why.length > 3 && !why.includes("\n"), word);
  }
});

for (const pack of [Pack.BSB, Pack.KJV]) {
  test(`ISC-53: ${pack.id}, learn.json carries the reviewed blocklist and divine names for this pack`, async () => {
    const learn = await loadLearn(pack);
    const words = new Set((await loadWords(pack)).map(([word]) => word));
    const inPack = (list: Iterable<string>) =>
      [...list].filter((word) => words.has(word)).sort();
    deepEqual(learn.blocklist, inPack(reasons.keys()));
    ok(learn.blocklist.length >= 40, `${learn.blocklist.length} entries`);
    deepEqual(learn.divineNames, inPack(divineNames));
    for (const word of ["god", "lord", "jesus", "christ"])
      ok(learn.divineNames.includes(word), word);
    for (const word of pack === Pack.KJV
      ? ["ass", "piss", "pisseth", "whore", "bastard"]
      : ["prostitute", "sexual"])
      ok(learn.blocklist.includes(word), word);
    const blocked = new Set(learn.blocklist);
    const divine = new Set(learn.divineNames);
    for (const f of learn.fragments) {
      ok(!f.some((word) => blocked.has(word)), f.join(" "));
      ok(!divine.has(f[0]) && !divine.has(f.at(-1)!), f.join(" "));
    }
  });

  test(`ISC-53: ${pack.id}, 100,000 beginner's lessons, no blocklisted word, no flagged word beside a divine name`, async () => {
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
            const words = lessonWords(String(lesson.generate(keys, rng)));
            words.forEach((word, j) => {
              if (blocked.has(word)) blockedHits++;
              if (!divine.has(word)) return;
              divineSeen++;
              const prev = words[j - 1];
              const next = words[j + 1];
              if (
                prev == null ||
                next == null ||
                blocked.has(prev) ||
                blocked.has(next) ||
                !trigrams.has(`${prev} ${word} ${next}`)
              )
                divineHits++;
            });
          }
        }
      }
    }
    equal(n, 100_000);
    equal(blockedHits, 0);
    equal(divineHits, 0);
    ok(divineSeen > 0, "divine names do appear, inside their verses");
  });
}

for (const [pack, books] of [
  // Books with many of the blocked words, and of the divine names.
  [Pack.BSB, ["genesis", "acts", "leviticus", "galatians", "ezekiel"]],
  [Pack.KJV, ["genesis", "acts", "leviticus", "2-kings", "judges"]],
] as const) {
  test(`${pack.id}: every phrase of 100 drills is a run of words of a verse he typed, with no blocked word`, async () => {
    const lists = await listsOf(pack);
    let drills = 0;
    let near = 0;
    for (const [seed, book] of books.entries()) {
      const verses = (await versesOf(pack, book)).slice(0, 700);
      const { texts, facts } = bibleOf(verses);
      const records = typeHistory(verses, { until, seed: 197 + seed });
      const blocked = new Set(lists.blocklist);
      near += verses.filter(({ text }) =>
        wordsOf(text).some((word) => blocked.has(word)),
      ).length;
      // Two histories a book, so that more than one stretch of it is the latest.
      for (const some of [records, records.slice(0, records.length / 2)]) {
        const history = historyOf([], some, facts);
        for (const request of requests) {
          const drill = makeDrill(request, history, lists);
          if (drill == null) continue;
          check(drill, history, lists, texts);
          deepEqual(drill.request, request);
          drills++;
        }
      }
    }
    ok(near > 100, `${near} verses hold a blocked word`);
    ok(drills >= 100, `${drills} drills`);
  });

  test(`${pack.id}: a drill of verses that are full of blocked words takes other words, or is no drill`, async () => {
    const lists = await listsOf(pack);
    const blocked = new Set(lists.blocklist);
    const all = await versesOf(pack, "leviticus");
    const verses = all.filter(({ text }) =>
      wordsOf(text).some((word) => blocked.has(word)),
    );
    const { texts, facts } = bibleOf(verses);
    const history = historyOf([], typeHistory(verses, { until }), facts);
    equal(makeDrill({ kind: "clean" }, history, lists), null);
    equal(makeDrill({ kind: "fast" }, history, lists), null);
    for (const word of blocked) {
      const spot = { level: "word", value: word } as const;
      equal(makeDrill({ kind: "spot", spot }, history, lists), null, word);
    }
    let marked = 0;
    for (const spot of spots) {
      const drill = makeDrill({ kind: "spot", spot }, history, lists);
      if (drill == null) continue;
      check(drill, history, lists, texts);
      marked++;
    }
    ok(marked > 0, "the words around a blocked one can still be drilled");
  });
}

test("a verse of another translation is never taken", async () => {
  const lists = await listsOf(Pack.BSB);
  const kjv = await versesOf(Pack.KJV, "acts");
  const bsb = (await versesOf(Pack.BSB, "acts")).slice(0, 60);
  const { facts } = bibleOf([...kjv, ...bsb]);
  const slow = { missRate: 0.2, wpm: 35, swing: 0 };
  // The verses of the other one are the latest, the slowest and the ones with the most missed keys.
  const theirs = typeHistory(kjv, { until, ...slow });
  const only = historyOf([], theirs, facts);
  const words = {
    kind: "words",
    pack: "kjv",
    book: "acts",
    chapter: 1,
  } as const;
  for (const request of [...requests, words])
    equal(makeDrill(request, only, lists), null);

  const mine = typeHistory(bsb, { until: theirs[0].finishedAt - 100_000_000 });
  const both = historyOf([], [...mine, ...theirs], facts);
  let drills = 0;
  for (const request of requests) {
    const drill = makeDrill(request, both, lists);
    if (drill == null) continue;
    drills++;
    for (const { pack } of isWords(drill) ? drill.items : [drill])
      equal(pack, "bsb");
    // The same drill as if nothing of the other one had been typed.
    deepEqual(drill, makeDrill(request, historyOf([], mine, facts), lists));
  }
  ok(drills > 10);
  equal(makeDrill(words, both, lists), null);
});

/** Acts 13 and the 480 verses before it, typed once each. */
async function acts() {
  const verses = await versesOf(Pack.BSB, "acts");
  const end = verses.findIndex(({ chapter }) => chapter === 14);
  const typed = verses.slice(end - 300, end);
  const { facts } = bibleOf(verses);
  return {
    verses: typed,
    facts,
    records: typeHistory(typed, { until }),
    lists: await listsOf(Pack.BSB),
  };
}

const rowOf = (record: TypedVerse): HistoryRow => {
  const { pack, book, chapter, verse, finishedAt } = record;
  const { speed, accuracy } = verseNumbers(record);
  return { pack, book, chapter, verse, speed, accuracy, ts: finishedAt };
};

test("the clean verse is the one of the latest 100 with the most missed keys", async () => {
  const { records, facts, lists } = await acts();
  const history = historyOf([], records, facts);
  const drill = makeDrill({ kind: "clean" }, history, lists) as VerseDrill;
  const blocked = new Set(lists.blocklist);
  const latest = history.typings
    .slice(-100)
    .filter(
      (verse) =>
        !wordsOf(facts.textOf(verse)!).some((word) => blocked.has(word)),
    );
  const most = Math.max(...latest.map(({ missed }) => missed!));
  equal(drill.before.misses, most);
  ok(drill.kind === "clean" && drill.mostMisses === 1);
  const typing = latest.find((one) => at(one) === at(drill))!;
  equal(drill.finishedAt, typing.finishedAt);
  equal(drill.before.speed, typing.speed);
  equal(typing.missed, most);
  // Typed again without a miss, it is no longer that verse.
  const again = {
    ...typing.record!,
    finishedAt: until + 100_000,
    keys: typing.record!.keys.map(({ expected, ms }) => ({ expected, ms })),
  };
  const next = makeDrill(
    { kind: "clean" },
    historyOf([], [...records, again], facts),
    lists,
  ) as VerseDrill;
  notEqual(at(next), at(drill));
  // And with nothing missed at all there is nothing to clean up.
  equal(
    makeDrill({ kind: "clean" }, historyOf([], [again], facts), lists),
    null,
  );
});

test("the faster verse is the slowest without a stop, and asks for a tenth more in whole words a minute", async () => {
  const { records, facts, lists } = await acts();
  const last = records.length - 1;
  // The slowest of all, because he stopped in it.
  const stopped = records.with(last, {
    ...records[last],
    keys: records[last].keys.map((key, i) =>
      i === 9 ? { ...key, ms: 90_000 } : key,
    ),
  });
  ok(holdsStop(stopped[last].keys));
  const drill = makeDrill(
    { kind: "fast" },
    historyOf([], stopped, facts),
    lists,
  ) as VerseDrill;
  notEqual(at(drill), at(stopped[last]));
  ok(drill.kind === "fast");
  const slowest = Math.min(
    ...stopped
      .slice(-100)
      .filter(({ keys }) => !holdsStop(keys))
      .map((record) => verseNumbers(record).speed),
  );
  equal(drill.before.speed, slowest);
  equal(drill.leastSpeed % 5, 0);
  equal(drill.leastSpeed / 5, Math.ceil((slowest / 5) * 1.1));

  // 50 words a minute asks for 55, not for 56.
  const verse = records[0];
  const row = { ...rowOf(verse), speed: 250 };
  const even = makeDrill({ kind: "fast" }, historyOf([row], [], facts), lists);
  ok(even?.kind === "fast" && even.leastSpeed === 275);
});

test("a verse with no record is drilled from the translation's text, unless a stop is likely in it", async () => {
  const { records, facts, lists } = await acts();
  const rows = records.slice(-20).map(rowOf);
  const slow = { ...rows[4], speed: 30 };
  const history = historyOf(rows.with(4, slow), [], facts);
  for (const kind of ["clean", "fast"] as const) {
    const drill = makeDrill({ kind }, history, lists) as VerseDrill;
    equal(drill.text, facts.textOf(drill));
    if (kind === "fast") notEqual(at(drill), at(slow));
  }
  // While the text is not loaded nothing can be said of it, and no words can be drilled without a record.
  const without = historyOf(rows, [], { ...facts, textOf: () => null });
  for (const request of requests)
    equal(makeDrill(request, without, lists), null);
  for (const spot of spots)
    equal(makeDrill({ kind: "spot", spot }, history, lists), null);
});

test("a record that is not the translation's text gives no drill", async () => {
  const { records, facts, lists } = await acts();
  const other = records.slice(-20).map((record) => ({
    ...record,
    keys: [...record.keys, { expected: "x", ms: 100 }],
  }));
  const history = historyOf([], other, facts);
  for (const request of requests)
    equal(makeDrill(request, history, lists), null);
});

test("a spot's drill is its own places, the slowest he typed, each from another verse", async () => {
  const { records, facts, lists } = await acts();
  const spot = { level: "pattern", value: "after-comma" } as const;
  const history = historyOf([], records, facts);
  const drill = makeDrill({ kind: "spot", spot }, history, lists) as WordDrill;
  equal(drill.kind, "spot");
  equal(drill.items.length, 5);
  equal(new Set(drill.items.map(at)).size, 5);
  const speeds = drill.items.map(({ before }) => before.speed);
  deepEqual(
    speeds,
    [...speeds].sort((a, b) => a - b),
  );
  for (const item of drill.items) {
    const text = facts.textOf(item)!;
    const [start, end] = item.phrase.mark.map((n) => n + item.phrase.start);
    ok(spotPlaces(text, spot).some(([a, b]) => a === start && b === end));
    // The numbers are those of that place in his record: the comma and the key after it.
    const { keys } = records.find((record) => at(record) === at(item))!;
    const time = keys[start].ms + keys[start + 1].ms;
    equal(item.before.speed, 120_000 / time);
    equal(
      item.before.misses,
      keys.slice(start, end).filter(({ wrong }) => wrong !== undefined).length,
    );
  }
  // One verse only: its own places have to do.
  const [verse] = records.filter(
    (record) => spotPlaces(facts.textOf(record)!, spot).length >= 2,
  );
  const few = makeDrill(
    { kind: "spot", spot },
    historyOf([], [verse], facts),
    lists,
  ) as WordDrill;
  ok(few.items.length >= 2);
});

test("a stop is left out of a place's numbers before the drill", async () => {
  const { records, facts, lists } = await acts();
  const spot = { level: "word", value: "synagogue" } as const;
  const [record] = records.filter(
    (one) => spotPlaces(facts.textOf(one)!, spot).length > 0,
  );
  const [[start]] = spotPlaces(facts.textOf(record)!, spot);
  const before = (keys: TypedVerse["keys"]) => {
    const history = historyOf([], [{ ...record, keys }], facts);
    const drill = makeDrill({ kind: "spot", spot }, history, lists);
    return (drill as WordDrill).items[0].before.speed;
  };
  const even = record.keys.map((key, i) => ({ ...key, ms: i === 0 ? 0 : 150 }));
  equal(Math.round(before(even)), 400);
  equal(
    Math.round(before(even.with(start, { ...even[start], ms: 9000 }))),
    400,
  );
});

test("a chapter's drill is its words that cost most, in their order, as far as the lists let them in", async () => {
  const { records, facts, lists } = await acts();
  const history = historyOf([], records, facts);
  const chapter = { pack: "bsb", book: "acts", chapter: 13 };
  const costly = costlyWords(typingsIn(history, chapter), history, Infinity);
  const drill = makeDrill({ kind: "words", ...chapter }, history, lists);
  // `items.test.ts` in the engine has the same with words that cost by hand. Here it is the real list.
  const items = drill == null ? [] : (drill as WordDrill).items;
  equal(items.length > 0, costly.length > 0);
  const { texts } = bibleOf(await versesOf(Pack.BSB, "acts"));
  if (drill != null) check(drill, history, lists, texts);
  const places = costly.map((one) => `${at(one)} ${one.word}`);
  // ISC-199: a costly word adds up its places in the chapter, and the drill has the misses each time.
  let several = 0;
  for (const { word, before } of items) {
    const { misses } = costly.find((one) => one.word === word)!;
    const times = typingsIn(history, chapter)
      .flatMap((typing) => facts.textOf(typing)!.match(/[A-Za-z]+/g) ?? [])
      .filter((one) => one.toLowerCase() === word.toLowerCase()).length;
    ok(Math.abs(before.misses - misses / times) < 1e-9, word);
    if (times > 1 && misses > 0) several++;
  }
  ok(several > 0, "one of them comes several times and was missed");
  const found = items.map((one) => places.indexOf(`${at(one)} ${one.word}`));
  ok(found.every((place) => place >= 0));
  deepEqual(
    found,
    [...found].sort((a, b) => a - b),
  );
});
