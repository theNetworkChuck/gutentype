import { accountHeader, loadBook, Pack } from "@gutentype/content";
import {
  compactVerse,
  keysBatchSize,
  keysPath,
  makeTypist,
  namePath,
  scorePath,
  type TypedVerse,
} from "@gutentype/engine";
import { removeOldAccount, signIn } from "./challenge-sync.ts";
import { type Flow, type Visit } from "./flows.ts";
import { pictures } from "./front-flows.ts";

/*
 * ISC-160, ISC-161, ISC-162, ISC-164: a signed-in, ranked person, whose best is above the score of today, sees the same
 * score and the same place everywhere, and nothing on Learn moves as the two arrive.
 */

const day = 86_400_000;
const listed = "Marginalia";
/** The numbers the picked drawing shows on Learn's first screen: two then and now, the score, the place and of how many. */
const numbersDrawn = 7;
const others = Array.from(
  { length: 24 },
  (_, i) => `ranked-${i + 1}@example.com`,
);

const readout = `document.querySelector('[data-gt="score"]')`;
const place = `${readout}?.querySelector('a[href$="/leaderboard"]')?.textContent`;
const standing = `${place} && { score: ${readout}.dataset.score, place: ${place} }`;
const button = `document.querySelector('[data-gt="learn-glance"] .gt-btn--main')`;

type Standing = { readonly score: string; readonly place: string };

async function verses() {
  const { chapters } = await loadBook(Pack.BSB, "john");
  return chapters.flatMap((texts, c) =>
    texts.flatMap((text, v) =>
      text === "" ? [] : [{ chapter: c + 1, verse: v + 1, text }],
    ),
  );
}

/** Verses of John as one made-up person typed them in Read, `each` a day, ending yesterday. */
async function typed(
  days: number,
  each: number,
  pace: (day: number) => { readonly wpm: number; readonly missRate: number },
): Promise<TypedVerse[]> {
  const john = await verses();
  const now = Date.now();
  return Array.from({ length: days * each }, (_, i) => {
    const { text, ...ref } = john[i % john.length];
    const on = Math.floor(i / each);
    // One letter stays slow, so that Learn has a lesson to offer, as in the drawing.
    return makeTypist({
      seed: 162 + i,
      ...pace(on),
      weaknesses: [
        {
          spot: { level: "letter", value: "b" },
          slowdown: 1.4,
          missRate: 0.25,
        },
      ],
    }).verse(
      { pack: "bsb", book: "john", ...ref },
      text,
      now - (days - on) * day + (i % each) * 180_000,
    );
  });
}

const call = (method: string, path: string, body: unknown) =>
  `fetch(${JSON.stringify(path)}, {
    method: ${JSON.stringify(method)},
    headers: { "content-type": "application/json", ${JSON.stringify(accountHeader)}: __PAGE_DATA__.user.id },
    body: ${JSON.stringify(JSON.stringify(body))},
  }).then((r) => r.status)`;

/** Signs in and puts the records in the account, as the app's own upload does. */
async function account(
  visit: Visit,
  email: string | undefined,
  records: readonly TypedVerse[],
): Promise<void> {
  await signIn(visit, await visit.newToken!(email));
  for (let i = 0; i < records.length; i += keysBatchSize) {
    const rows = records.slice(i, i + keysBatchSize).map(compactVerse);
    const status = await visit.page.evaluate<number>(
      call("PUT", keysPath, { pack: "bsb", rows }),
    );
    if (status !== 204)
      throw new Error(`Not so: keystrokes are kept (${status})`);
  }
}

/** Where Learn's button stands at every frame, from the first one that draws it. */
const watchButton = `window.gtTops = [];
  (function frame() {
    const top = ${button}?.getBoundingClientRect().top;
    if (top != null) window.gtTops.push(Math.round(top));
    requestAnimationFrame(frame);
  })()`;

/** Opens Learn with the rank held back, so the score stands alone for a while, then lets it in. */
async function learnAsItArrives(visit: Visit): Promise<void> {
  const { page } = visit;
  const held: string[] = [];
  const stop = page.listen(({ method, params }) => {
    if (method === "Fetch.requestPaused") held.push(params.requestId);
  });
  await page.call("Fetch.enable", {
    patterns: [{ urlPattern: `*${scorePath}` }],
  });
  const { identifier } = await page.call(
    "Page.addScriptToEvaluateOnNewDocument",
    { source: watchButton },
  );
  try {
    await visit.goTo("/learn");
    await visit.check(
      "the score stands without its place",
      `/\\d/.test(${readout}?.dataset.score ?? "") && ${button} != null && !(${place}) && window.gtTops.length > 0`,
    );
    const alone = await page.evaluate<number[]>("window.gtTops");
    for (const requestId of held.splice(0)) {
      await page.call("Fetch.continueRequest", { requestId });
    }
    await page.call("Fetch.disable");
    await visit.check("the place arrives", `${place} != null`);
    const all = await page.evaluate<number[]>(
      `new Promise((done) => setTimeout(() => done(window.gtTops), 500))`,
    );
    if (all.length <= alone.length || new Set(all).size !== 1) {
      throw new Error(
        `Not so: the button keeps its place (${[...new Set(all)].join(", ")})`,
      );
    }
  } finally {
    stop();
    await page.call("Page.removeScriptToEvaluateOnNewDocument", { identifier });
  }
}

async function checkRank(
  visit: Visit,
  out: string,
  made: (string | undefined)[],
): Promise<void> {
  const { page } = visit;
  // Twenty-four other people, each a little faster than the one before.
  for (const [i, email] of others.entries()) {
    made.push(email);
    await account(
      visit,
      email,
      await typed(1, 25, () => ({ wpm: 24 + i * 3, missRate: 0.02 })),
    );
  }
  await removeOldAccount(visit);
  // Six weeks: fast at first and slower in the last two, so the best is above the score of today.
  made.push(undefined);
  await account(
    visit,
    undefined,
    await typed(42, 20, (on) =>
      on < 28 ? { wpm: 60, missRate: 0.01 } : { wpm: 48, missRate: 0.04 },
    ),
  );
  const named = await page.evaluate<number>(
    call("PUT", namePath, { name: listed }),
  );
  if (named !== 200) throw new Error(`Not so: the name is taken (${named})`);
  await visit.goTo("/account");
  await visit.pressButton("I agree");

  await visit.goTo("/");
  await visit.check("the front page has the place", `!!(${standing})`);
  const front = await page.evaluate<Standing>(standing);
  const ranked = Number(/of ([\d,]+) people/.exec(front.place)?.[1]);
  if (!(ranked > others.length)) {
    throw new Error(`Not so: all twenty-five are ranked (${front.place})`);
  }
  const best = await page.evaluate<string>(
    `${readout}.querySelector(".gt-score__best")?.textContent ?? ""`,
  );
  if (!best.startsWith("Best ")) {
    throw new Error("Not so: the best differs from the score");
  }
  await pictures(visit, out, "score-rank-shown");

  const same = async (where: string) => {
    await visit.check(`${where} has the place`, `!!(${standing})`);
    const here = await page.evaluate<Standing>(standing);
    if (here.score !== front.score || here.place !== front.place) {
      throw new Error(
        `Not so: ${where} says ${here.score}, ${here.place}; the front page ${front.score}, ${front.place}`,
      );
    }
  };
  await visit.goTo("/read/john/1");
  await same("Read");
  await learnAsItArrives(visit);
  await same("Learn");
  const glance = await page.evaluate<string>(
    `document.querySelector('[data-gt="learn-glance"]').innerText`,
  );
  if (
    glance.match(/\d[\d,.]*/g)!.length > numbersDrawn ||
    /best/i.test(glance)
  ) {
    throw new Error(
      `Not so: Learn's first screen has ${numbersDrawn} numbers at most and no best: ${glance.replace(/\s+/g, " ")}`,
    );
  }
  await visit.goTo("/profile");
  await same("Profile");
  await visit.check(
    "Profile names the listing",
    `document.querySelector('[data-gt="listed-name"]')?.textContent.includes("On the leaderboard as ${listed}")`,
  );
  await visit.goTo("/leaderboard");
  const own = `document.querySelector('[data-you="true"]')`;
  await visit.check(
    "the leaderboard's own row has the same place and the best",
    `(() => {
      const [at, , score] = [...(${own}?.children ?? [])].map((e) => e.textContent);
      return at === ${JSON.stringify(front.place)}.match(/^[\\d,]+/)[0] && ${JSON.stringify(best)} === "Best " + score;
    })()`,
  );
}

async function rankShown(visit: Visit, out: string) {
  // Every account this flow makes, listed before it is made: they go after a pass and after a fault alike.
  const made: (string | undefined)[] = [];
  const clear = async () => {
    for (const email of made) {
      await removeOldAccount(visit, await visit.newToken!(email));
    }
  };
  try {
    await checkRank(visit, out, made);
  } catch (err) {
    // The fault of the flow is the one to report.
    await clear().catch((cause) => console.error("Accounts are left:", cause));
    throw err;
  }
  // Leave the ranking as it was for the flows that follow.
  return clear;
}

export const scoreFlows: readonly Flow[] = [
  {
    id: "score-rank-shown",
    address: "/",
    reach:
      "Sign in with six weeks of keyboard typing in Read, a listed name and the agreement, among 24 other ranked accounts.",
    can: "See the same score and the same place on the front page, in Read, on Learn and on Profile, and find that place on the leaderboard.",
    proof: `The four pages say one score and one place, and the leaderboard's own row says that place and the best. Learn's first screen has ${numbersDrawn} numbers at most, without the best, and its button does not move as the score and the rank arrive. Profile names the listing.`,
    fresh: true,
    signsIn: true,
    run: rankShown,
  },
];
