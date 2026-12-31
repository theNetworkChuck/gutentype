import { readFile } from "node:fs/promises";
import { afterEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { keysAgreement } from "@gutentype/engine";
import { cleanup, fireEvent, render } from "@testing-library/react";
import less from "less";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, useLocation } from "react-router";
import { deepEqual, equal, isFalse, isNull, isTrue } from "rich-assert";
import {
  ScoreReadout,
  type ScoreReadoutProps,
  type ScoreView,
} from "../index.ts";

afterEach(cleanup);

function Address() {
  return <output>{useLocation().pathname}</output>;
}

function show(view: ScoreView, size?: ScoreReadoutProps["size"]) {
  const { container } = render(
    <MemoryRouter>
      <ScoreReadout view={view} size={size} />
      <Address />
    </MemoryRouter>,
  );
  const part = container.querySelector<HTMLElement>('[data-gt="score"]')!;
  return {
    part,
    text: part.textContent!.replace(/\s+/g, " ").trim(),
    links: part.querySelectorAll("a"),
    address: () => container.querySelector("output")!.textContent,
  };
}

const account = {
  kind: "account",
  best: 548,
  place: 312,
  ranked: 2418,
} as const;

test("ISC-161, ISC-162: every size shows the current score and the place of the best score", () => {
  for (const size of ["line", "side", "inline"] as const) {
    const { part, text, links, address } = show(
      { state: "ready", score: 515, rank: account },
      size,
    );
    equal(part.dataset.score, "515");
    equal(text, "515 Gutentype score 312th of 2,418 people · Best 548");
    equal(links.length, 1);
    equal(links[0].textContent, "312th of 2,418 people");
    fireEvent.click(links[0]);
    equal(address(), "/leaderboard");
    if (size === "inline") {
      equal(part.tagName, "SPAN", "fits inside Read's paragraph");
      isNull(part.querySelector("div, p"));
    }
  }
});

test("ISC-160: the best can be left out; the score and the rank stay", () => {
  const { container } = render(
    <MemoryRouter>
      <ScoreReadout
        view={{ state: "ready", score: 515, rank: account }}
        size="side"
        showBest={false}
      />
    </MemoryRouter>,
  );
  equal(
    container.textContent!.replace(/\s+/g, " ").trim(),
    "515 Gutentype score 312th of 2,418 people",
  );
});

test("ISC-161: every state draws the line under the score, and none wears the counter's classes", () => {
  for (const size of ["line", "side"] as const) {
    for (const view of [
      { state: "pending" },
      { state: "ready", score: 515, rank: null },
      { state: "ready", score: 515, rank: account },
    ] as const) {
      const { part } = show(view, size);
      equal(part.querySelectorAll(".gt-score__parts").length, 1);
      isNull(part.closest('[class*="gt-bible"]'));
      isNull(part.querySelector('[class*="gt-bible"]'));
      cleanup();
    }
  }
});

test("ISC-162: write the place in words, without repeating the current score", () => {
  for (const [place, word] of [
    [1, "1st"],
    [2, "2nd"],
    [3, "3rd"],
    [4, "4th"],
    [11, "11th"],
    [12, "12th"],
    [13, "13th"],
    [21, "21st"],
    [111, "111th"],
    [1012, "1,012th"],
  ] as const) {
    const { text } = show({
      state: "ready",
      score: 548,
      rank: { ...account, place },
    });
    equal(text, `548 Gutentype score ${word} of 2,418 people`);
  }
});

test("ISC-179: a local place counts the visitor once and offers sign-in", () => {
  const { text, links, address } = show({
    state: "ready",
    score: 513,
    rank: { kind: "spread", place: 21, ranked: 20 },
  });
  equal(text, "513 Gutentype score Would be 21st of 21. Sign in to be ranked");
  equal(links.length, 1);
  equal(links[0].textContent, "Sign in to be ranked");
  fireEvent.click(links[0]);
  equal(address(), "/account");
});

test("ISC-162, ISC-179: score alone before the ranking opens or when unavailable", () => {
  for (const rank of [
    null,
    { kind: "spread", place: 2, ranked: 19 },
    { ...account, place: 2, ranked: 19 },
  ] as const) {
    const { text, links } = show({ state: "ready", score: 0, rank });
    equal(text, "0 Gutentype score");
    equal(links.length, 0);
  }
});

test("ISC-161, ISC-182: waiting state asks for one keyboard verse, including touch-only typing", () => {
  for (const [remaining, touchOnly, words] of [
    [25, false, "Type a verse in Read on a keyboard."],
    [1, false, "Type 1 more verse in Read on a keyboard."],
    [25, true, "A score needs a keyboard. Type a verse in Read."],
  ] as const) {
    const { part, text, links } = show({
      state: "waiting",
      remaining,
      touchOnly,
    });
    equal(text, `– Gutentype score ${words}`);
    isFalse(part.hasAttribute("data-score"));
    equal(links.length, 0);
  }
});

test("ISC-161: the server can wait without a router, a score, a rank or a countdown", () => {
  const html = renderToStaticMarkup(
    <ScoreReadout view={{ state: "pending" }} />,
  );
  isTrue(html.includes('aria-busy="true"'));
  isFalse(/data-score=|href=|\d/.test(html));
  const { part, text } = show({ state: "unavailable" });
  isFalse(part.hasAttribute("aria-busy"));
  equal(text, "– Gutentype score Not available");
});

test("ISC-177: inside Read's words the readout holds no height and changes no wrapping", async () => {
  const sheets = await Promise.all(
    ["./score.less", "../../../gutentype-ink/lib/styles/challenge.less"].map(
      async (path) => {
        const file = fileURLToPath(new URL(path, import.meta.url));
        const { css } = await less.render(await readFile(file, "utf8"), {
          filename: file,
        });
        return css.replace(/\/\*[\s\S]*?\*\//g, "");
      },
    ),
  );
  // Every rule, those inside a media query too.
  const rules = [...sheets.join("\n").matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  const shaping =
    /(?<![-\w])(?:(?:min-)?(?:block-size|height)|display|text-wrap|white-space)\s*:[^;]+/g;
  const reaching = new Set<string>();
  for (const view of [
    { state: "pending" },
    { state: "ready", score: 515, rank: null },
    { state: "ready", score: 515, rank: account },
    {
      state: "ready",
      score: 515,
      rank: { kind: "spread", place: 21, ranked: 20 },
    },
  ] as const) {
    const { part } = show(view, "inline");
    const nodes = [part, ...part.querySelectorAll("*")];
    for (const [, selectors, body] of rules) {
      for (const selector of selectors.split(",").map((one) => one.trim())) {
        if (!selector.includes("gt-score")) continue;
        if (!nodes.some((node) => node.matches(selector))) continue;
        for (const [declaration] of body.matchAll(shaping)) {
          reaching.add(`${selector} { ${declaration.trim()} }`);
        }
      }
    }
    equal(part.querySelector(".gt-score__parts, .gt-score__n"), null);
    cleanup();
  }
  // What the released readout had, and nothing more.
  deepEqual([...reaching].sort(), [
    ".gt-score a { display: inline-block }",
    ".gt-score__best { white-space: nowrap }",
    ".gt-score__estimate { display: inline-block }",
  ]);
});

test("ISC-182, ISC-195, ISC-209: detail shows verse count, change with word and shape, Why it moved link, and remaining verses to rank", () => {
  const day = Date.UTC(2026, 11, 29, 18, 0, 0);

  // 1 verse, first day: shows from 1 verse, Why it moved, and 24 more verses to be ranked.
  const one = show({
    state: "ready",
    score: 812,
    rank: null,
    detail: {
      standing: { score: 812, verses: 1, before: null, range: null },
      toRank: 24,
      notSaved: false,
    },
  });
  isTrue(one.text.includes("from 1 verse"));
  isTrue(one.text.includes("24 more verses to be ranked"));
  const why = one.part.querySelector<HTMLAnchorElement>(
    '[data-gt="score-why"]',
  )!;
  equal(why.textContent, "Why it moved");
  fireEvent.click(why);
  equal(one.address(), "/learn/score");
  cleanup();

  // 12 verses across 2 days: shows change with word + shape AND from 12 verses, plus 13 more to rank.
  const twelve = show({
    state: "ready",
    score: 820,
    rank: null,
    detail: {
      standing: {
        score: 820,
        verses: 12,
        before: { score: 812, finishedAt: day },
        range: null,
      },
      toRank: 13,
      notSaved: false,
    },
  });
  const upMove = twelve.part.querySelector<HTMLElement>(
    '[data-gt="score-move"]',
  )!;
  equal(upMove.dataset.way, "up");
  isTrue(upMove.querySelector('.gt-sym[data-sym="up"]') != null);
  isTrue(upMove.textContent!.includes("up 8 since"));
  isTrue(twelve.text.includes("from 12 verses"));
  isTrue(twelve.text.includes("13 more verses to be ranked"));
  cleanup();

  // 100 verses, down change, ranked: word + down shape, Why it moved, and rank link.
  const down = show({
    state: "ready",
    score: 800,
    rank: account,
    detail: {
      standing: {
        score: 800,
        verses: 100,
        before: { score: 815, finishedAt: day },
        range: { low: 780, high: 860 },
      },
      toRank: 0,
      notSaved: false,
    },
  });
  const downMove = down.part.querySelector<HTMLElement>(
    '[data-gt="score-move"]',
  )!;
  equal(downMove.dataset.way, "down");
  isTrue(downMove.querySelector('.gt-sym[data-sym="down"]') != null);
  isTrue(downMove.textContent!.includes("down 15 since"));
  isFalse(down.text.includes("from 100 verses"));
  isTrue(down.text.includes("312th of 2,418 people"));
  cleanup();

  // No change: word + dash shape (ISC-209).
  const same = show({
    state: "ready",
    score: 815,
    rank: null,
    detail: {
      standing: {
        score: 815,
        verses: 100,
        before: { score: 815, finishedAt: day },
        range: { low: 780, high: 860 },
      },
      toRank: 0,
      notSaved: false,
    },
  });
  const sameMove = same.part.querySelector<HTMLElement>(
    '[data-gt="score-move"]',
  )!;
  equal(sameMove.dataset.way, "same");
  isTrue(sameMove.querySelector(".gt-score__dash") != null);
  isTrue(sameMove.textContent!.includes("no change since"));
  cleanup();

  // Inline size with detail keeps inline DOM structure.
  const inline = show(
    {
      state: "ready",
      score: 815,
      rank: null,
      detail: {
        standing: { score: 815, verses: 12, before: null, range: null },
        toRank: 13,
        notSaved: false,
      },
    },
    "inline",
  );
  equal(inline.part.tagName, "SPAN");
  isNull(inline.part.querySelector("div, p"));
  isTrue(inline.text.includes("Why it moved"));
});

test("ISC-160, ISC-204: Learn holds the second line of the rank's place before it is known, for whoever can get one", () => {
  const holds = (view: ScoreView, props?: Partial<ScoreReadoutProps>) => {
    cleanup();
    const { container } = render(
      <MemoryRouter>
        <ScoreReadout view={view} size="side" keysAt="line" {...props} />
      </MemoryRouter>,
    );
    return container.querySelector(".gt-score--holds") != null;
  };
  const guest = { kind: "spread", place: 312, ranked: 2418 } as const;
  const states = [
    { state: "pending" },
    { state: "ready", score: 515, rank: null },
    { state: "ready", score: 515, rank: guest },
  ] as const;
  const page = globalThis as { __PAGE_DATA__?: unknown };
  try {
    for (const view of states) {
      isTrue(holds(view), "signed out");
      isFalse(holds(view, { keysAt: "account" }), "not on another page");
    }
    page.__PAGE_DATA__ = {
      user: { id: "made-up-4", email: null, externalId: [] },
      settings: null,
    };
    for (const view of states) isTrue(holds(view), "not agreed");
    keysAgreement.give("made-up-4");
    for (const view of states) isFalse(holds(view), "agreed: one line");
  } finally {
    keysAgreement.forget("made-up-4");
    delete page.__PAGE_DATA__;
  }
});
