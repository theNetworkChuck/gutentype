/*
 * ISC-164 (all-time leaderboard: top 100 + viewer neighbourhood, "You" mark not by colour alone),
 * ISC-163 / ISC-166 (plain public GET with no score/keystrokes/id sent; no email, id, or picture shown).
 */
import { afterEach, test } from "node:test";
import { fakeAdapter, FakeHttpResponse, type HttpRequest } from "@fastr/fetch";
import { type ScoreView } from "@gutentype/challenge";
import { GutentypePaths, leaderboardCopy } from "@gutentype/content";
import {
  accountHeader,
  leaderboardPath,
  type LeaderboardResponse,
  scorePath,
} from "@gutentype/engine";
import { type PageData } from "@keybr/pages-shared";
import { act, cleanup, render } from "@testing-library/react";
import { deepEqual, equal, isNotNull, isNull, isTrue } from "rich-assert";
import { TestProviders } from "../providers.test-helper.tsx";
import { LeaderboardPage } from "./LeaderboardPage.tsx";

afterEach(() => {
  cleanup();
  fakeAdapter.reset();
});

const signedOutWords =
  "Signed out, a score is worked out in this browser and is not on the board. To be listed there, sign in, agree to keep your typing and choose a name.";
const emptyWords =
  "Nobody is listed yet. To be on the board, a person needs a rank (25 verses typed on a keyboard in Read), an account that has agreed to keep its typing, and a name chosen on the account page.";
const waitingWords =
  "To be listed, sign in, agree to keep your typing, type 25 verses on a keyboard in Read and choose a name.";
const laterWords = "Your place shows here once 20 people are ranked.";
const getOnWords =
  "To get on the board, type 25 verses in Read on a keyboard, agree on your account page to keep your keystrokes, and choose a name there.";

/** The server's record of the signed-in person. */
function standingIs(place: number | null, ranked: number) {
  fakeAdapter.on.GET(scorePath).replyWith({
    score: null,
    best: null,
    keyboardVerses: 0,
    place,
    ranked,
    name: null,
  });
}

const signedOutScore: ScoreView = {
  state: "ready",
  score: 513,
  rank: { kind: "spread", place: 312, ranked: 2418 },
};

const signedInScore: ScoreView = {
  state: "ready",
  score: 513,
  rank: { kind: "account", best: 513, place: 312, ranked: 2418 },
};

const underTwentyScore: ScoreView = {
  state: "ready",
  score: 513,
  rank: null,
};

const signedInUser: NonNullable<PageData["user"]> = {
  id: "user-1",
  email: "reader@example.com",
  name: "Reader",
  anonymized: false,
  externalId: [],
  order: null,
  createdAt: "2026-01-01T00:00:00.000Z",
};

function renderBoard(
  score: ScoreView = signedOutScore,
  user: PageData["user"] = null,
) {
  return render(
    <TestProviders path={GutentypePaths.leaderboard} user={user}>
      <LeaderboardPage score={score} />
    </TestProviders>,
  );
}

test("shows a loading status before the leaderboard response arrives", async () => {
  let resolve!: () => void;
  fakeAdapter.on.GET(leaderboardPath).reply(async (req) => {
    await new Promise<void>((r) => {
      resolve = r;
    });
    return FakeHttpResponse.of({ top: [], around: [], you: null })(req);
  });

  const view = renderBoard();
  const status = view.getByRole("status");
  equal(status.getAttribute("aria-busy"), "true");
  equal(status.textContent, "Loading leaderboard…");

  await act(async () => {
    resolve();
  });
  isNull(view.queryByRole("status"));
  isNotNull(view.getByText(emptyWords));
});

test("shows empty message when no scores are listed", async () => {
  fakeAdapter.on.GET(leaderboardPath).replyWith({
    top: [],
    around: [],
    you: null,
  } satisfies LeaderboardResponse);

  const view = renderBoard();
  await act(async () => {});

  isNotNull(view.getByText(leaderboardCopy.heading));
  isNotNull(view.getByText(leaderboardCopy.intro));
  isNotNull(view.getByText(emptyWords));
  isNull(view.queryByRole("list"));
});

test("shows an alert when the leaderboard request fails", async () => {
  fakeAdapter.on.GET(leaderboardPath).replyWith("", { status: 503 });

  const view = renderBoard();
  await act(async () => {});

  const alert = view.getByRole("alert");
  equal(alert.textContent, "The leaderboard is unavailable right now.");
});

test("renders top scores with place, name, and score only", async () => {
  const payload: LeaderboardResponse = {
    top: [
      { place: 1, name: "Quillfeather", score: 1242 },
      { place: 2, name: "TwelveStones", score: 1207 },
      { place: 3, name: "inkwell_ivy", score: 1167 },
    ],
    around: [],
    you: null,
  };
  fakeAdapter.on.GET(leaderboardPath).replyWith(payload);

  const view = renderBoard();
  await act(async () => {});

  const items = view.getAllByRole("listitem");
  equal(items.length, 3);
  deepEqual(
    items.map((el) => el.textContent),
    ["1Quillfeather1,242", "2TwelveStones1,207", "3inkwell_ivy1,167"],
  );
  isNull(view.container.querySelector("img"));
  isNull(view.container.querySelector('[data-you="true"]'));
});

test("marks the viewer in top with You without duplicating rows or showing a gap", async () => {
  const payload: LeaderboardResponse = {
    top: [
      { place: 1, name: "Quillfeather", score: 1242 },
      { place: 2, name: "Marginalia", score: 1207 },
      { place: 3, name: "inkwell_ivy", score: 1167 },
    ],
    around: [
      { place: 1, name: "Quillfeather", score: 1242 },
      { place: 2, name: "Marginalia", score: 1207 },
      { place: 3, name: "inkwell_ivy", score: 1167 },
    ],
    you: "Marginalia",
  };
  fakeAdapter.on.GET(leaderboardPath).replyWith(payload);

  const view = renderBoard(signedInScore, signedInUser);
  await act(async () => {});

  const items = view.getAllByRole("listitem");
  equal(items.length, 3);
  equal(items[1].getAttribute("data-you"), "true");
  equal(items[1].textContent, "2YouMarginalia1,207");
  isNull(view.queryByText("…"));
});

test("shows a separator and viewer neighbourhood when viewer is below top", async () => {
  const payload: LeaderboardResponse = {
    top: [
      { place: 1, name: "Quillfeather", score: 1242 },
      { place: 2, name: "TwelveStones", score: 1207 },
    ],
    around: [
      { place: 311, name: "Sandal Strap", score: 517 },
      { place: 312, name: "Marginalia", score: 513 },
      { place: 313, name: "fig_and_olive", score: 509 },
    ],
    you: "Marginalia",
  };
  fakeAdapter.on.GET(leaderboardPath).replyWith(payload);

  const view = renderBoard(signedInScore, signedInUser);
  await act(async () => {});

  const list = view.getByRole("list", { name: leaderboardCopy.heading });
  const rows = [...list.querySelectorAll("li")];
  equal(rows.length, 6);
  equal(rows[2].textContent, "…");
  equal(rows[2].getAttribute("aria-hidden"), "true");
  equal(rows[4].getAttribute("data-you"), "true");
  equal(rows[4].textContent, "312YouMarginalia513");
});

test("deduplicates overlap at the boundary without adding a false gap", async () => {
  const payload: LeaderboardResponse = {
    top: [
      { place: 99, name: "KeysOfMine", score: 804 },
      { place: 100, name: "tab_stop", score: 800 },
    ],
    around: [
      { place: 100, name: "tab_stop", score: 800 },
      { place: 101, name: "Marginalia", score: 795 },
      { place: 102, name: "fig_and_olive", score: 790 },
    ],
    you: "Marginalia",
  };
  fakeAdapter.on.GET(leaderboardPath).replyWith(payload);

  const view = renderBoard(signedInScore, signedInUser);
  await act(async () => {});

  const items = view.getAllByRole("listitem");
  equal(items.length, 4);
  deepEqual(
    items.map((el) => el.textContent),
    [
      "99KeysOfMine804",
      "100tab_stop800",
      "101YouMarginalia795",
      "102fig_and_olive790",
    ],
  );
  isNull(view.queryByText("…"));
});

test("omits the gap mark when ties at the end of top leave no skipped places", async () => {
  const payload: LeaderboardResponse = {
    top: [
      { place: 99, name: "KeysOfMine", score: 804 },
      { place: 99, name: "tab_stop", score: 804 },
    ],
    around: [
      { place: 101, name: "Marginalia", score: 795 },
      { place: 102, name: "fig_and_olive", score: 790 },
    ],
    you: "Marginalia",
  };
  fakeAdapter.on.GET(leaderboardPath).replyWith(payload);

  const view = renderBoard(signedInScore, signedInUser);
  await act(async () => {});

  const items = view.getAllByRole("listitem");
  equal(items.length, 4);
  isNull(view.queryByText("…"));
});

test("draws the gap mark when places really skip after ties at the end of top", async () => {
  const payload: LeaderboardResponse = {
    top: [
      { place: 99, name: "KeysOfMine", score: 804 },
      { place: 99, name: "tab_stop", score: 804 },
    ],
    around: [{ place: 102, name: "Marginalia", score: 795 }],
    you: "Marginalia",
  };
  fakeAdapter.on.GET(leaderboardPath).replyWith(payload);

  const view = renderBoard(signedInScore, signedInUser);
  await act(async () => {});

  isNotNull(view.getByText("…"));
});

test("ISC-163 / ISC-166: signed-out visit sends only plain GET and renders no extra identifiers", async () => {
  const seen: HttpRequest[] = [];
  fakeAdapter.on.GET(leaderboardPath).reply(async (req) => {
    seen.push(req);
    return FakeHttpResponse.of({
      top: [
        {
          place: 1,
          name: "Quillfeather",
          score: 1242,
          email: "secret@example.com",
          id: "acct-999",
          picture: "https://example.com/avatar.png",
          speed: 128.4,
          accuracy: 98.9,
        },
      ],
      around: [],
      you: null,
    })(req);
  });

  const view = renderBoard(signedOutScore);
  await act(async () => {});

  equal(seen.length, 1);
  const [req] = seen;
  equal(req.method, "GET");
  equal(req.url, leaderboardPath);
  isNull(req.body);
  isTrue(!req.headers?.has(accountHeader));

  const text = view.container.textContent ?? "";
  isTrue(!text.includes("secret@example.com"));
  isTrue(!text.includes("acct-999"));
  isTrue(!text.includes("128.4"));
  isTrue(!text.includes("98.9"));
  isNull(view.container.querySelector("img"));
  isNotNull(view.getByText(signedOutWords));
  equal(
    view
      .getByRole("link", { name: "Sign in to be listed" })
      .getAttribute("href"),
    GutentypePaths.account,
  );
});

test("ISC-164: signed-in ranked viewer without a name sees notice to choose a name", async () => {
  fakeAdapter.on.GET(leaderboardPath).replyWith({
    top: [{ place: 1, name: "Quillfeather", score: 1242 }],
    around: [],
    you: null,
  } satisfies LeaderboardResponse);

  const view = renderBoard(signedInScore, signedInUser);
  await act(async () => {});

  isNotNull(view.getByText("You are ranked, but not listed yet."));
  equal(
    view.getByRole("link", { name: "Choose a name" }).getAttribute("href"),
    GutentypePaths.account,
  );
  isNull(view.container.querySelector('[data-you="true"]'));
});

test("asks a signed-in ranked viewer to choose a name even when no scores are listed yet", async () => {
  fakeAdapter.on.GET(leaderboardPath).replyWith({
    top: [],
    around: [],
    you: null,
  } satisfies LeaderboardResponse);

  const view = renderBoard(signedInScore, signedInUser);
  await act(async () => {});

  isNotNull(view.getByText("You are ranked, but not listed yet."));
  equal(
    view.getByRole("link", { name: "Choose a name" }).getAttribute("href"),
    GutentypePaths.account,
  );
});

test("shows a signed-in viewer's own row, with no waiting words over it, while fewer than 20 are ranked", async () => {
  fakeAdapter.on.GET(leaderboardPath).replyWith({
    top: [],
    around: [],
    you: "Marginalia",
  } satisfies LeaderboardResponse);

  const view = renderBoard(underTwentyScore, signedInUser);
  await act(async () => {});

  isNull(view.queryByText(/fills in/));
  isNull(view.queryByText("You are ranked, but not listed yet."));
  const items = view.getAllByRole("listitem");
  equal(items.length, 1);
  equal(items[0].getAttribute("data-you"), "true");
  equal(items[0].textContent, "—YouMarginalia513");
});

test("says nothing of 20 people alongside the choose-a-name ask for an unnamed signed-in viewer", async () => {
  fakeAdapter.on.GET(leaderboardPath).replyWith({
    top: [],
    around: [],
    you: null,
  } satisfies LeaderboardResponse);

  standingIs(3, 10);
  const view = renderBoard(underTwentyScore, signedInUser);
  await act(async () => {});

  isNull(view.queryByText(/fills in/));
  isNotNull(view.getByText("You are ranked, but not listed yet."));
  equal(
    view.getByRole("link", { name: "Choose a name" }).getAttribute("href"),
    GutentypePaths.account,
  );
});

test("says nothing of 20 people alongside the sign-in notice for a signed-out viewer with a score", async () => {
  fakeAdapter.on.GET(leaderboardPath).replyWith({
    top: [],
    around: [],
    you: null,
  } satisfies LeaderboardResponse);

  const view = renderBoard(underTwentyScore);
  await act(async () => {});

  isNull(view.queryByText(/fills in/));
  isNotNull(view.getByText(signedOutWords));
  equal(
    view
      .getByRole("link", { name: "Sign in to be listed" })
      .getAttribute("href"),
    GutentypePaths.account,
  );
});

test("shows a sign-in notice for a signed-out viewer with no score yet", async () => {
  fakeAdapter.on.GET(leaderboardPath).replyWith({
    top: [{ place: 1, name: "Quillfeather", score: 1242 }],
    around: [],
    you: null,
  } satisfies LeaderboardResponse);

  const view = renderBoard({
    state: "waiting",
    remaining: 5,
    touchOnly: false,
  });
  await act(async () => {});

  isNotNull(view.getByText(waitingWords));
  equal(
    view.getByRole("link", { name: "Sign in" }).getAttribute("href"),
    GutentypePaths.account,
  );
});

test("does not flash a sign-in notice while the score is still pending", async () => {
  fakeAdapter.on.GET(leaderboardPath).replyWith({
    top: [{ place: 1, name: "Quillfeather", score: 1242 }],
    around: [],
    you: null,
  } satisfies LeaderboardResponse);

  const view = renderBoard({ state: "pending" });
  await act(async () => {});

  isNull(view.queryByText(waitingWords));
  isNull(view.queryByText(signedOutWords));
});

test("appends the signed-in viewer own row when top has others and around is empty", async () => {
  fakeAdapter.on.GET(leaderboardPath).replyWith({
    top: [{ place: 1, name: "Quillfeather", score: 700 }],
    around: [],
    you: "Marginalia",
  } satisfies LeaderboardResponse);

  const view = renderBoard(underTwentyScore, signedInUser);
  await act(async () => {});

  isNull(view.queryByText(/fills in/));
  const items = view.getAllByRole("listitem");
  equal(items.length, 2);
  equal(items[1].getAttribute("data-you"), "true");
  equal(items[1].textContent, "—YouMarginalia513");
});

test("ISC-164: a signed-in account with no rank is told what gets it on the board, not that it is ranked", async () => {
  for (const score of [
    underTwentyScore,
    { state: "waiting", remaining: 5, touchOnly: false },
  ] as const) {
    fakeAdapter.on.GET(leaderboardPath).replyWith({
      top: [{ place: 1, name: "Quillfeather", score: 1242 }],
      around: [],
      you: null,
    } satisfies LeaderboardResponse);
    standingIs(null, 40);

    const view = renderBoard(score, signedInUser);
    await act(async () => {});

    isNotNull(view.getByText(getOnWords));
    isNull(view.queryByText("You are ranked, but not listed yet."));
    isNull(view.queryByRole("link", { name: "Choose a name" }));
    cleanup();
    fakeAdapter.reset();
  }
});

test("asks nothing of a signed-in viewer whose place could not be read", async () => {
  fakeAdapter.on.GET(leaderboardPath).replyWith({
    top: [],
    around: [],
    you: null,
  } satisfies LeaderboardResponse);
  fakeAdapter.on.GET(scorePath).replyWith("", { status: 503 });

  const view = renderBoard(underTwentyScore, signedInUser);
  await act(async () => {});

  isNull(view.queryByText(getOnWords));
  isNull(view.queryByText("You are ranked, but not listed yet."));
});

test("ISC-162: a board that shows names never says it is still to fill in", async () => {
  fakeAdapter.on.GET(leaderboardPath).replyWith({
    top: [{ place: 1, name: "Quillfeather", score: 1242 }],
    around: [],
    you: null,
  } satisfies LeaderboardResponse);

  const view = renderBoard(underTwentyScore);
  await act(async () => {});

  isNull(view.queryByText(/fills in/));
});

test("ISC-164: an empty board says what puts a person on it, whether 0, 1 or 25 people are ranked", async () => {
  for (const ranked of [0, 1, 25]) {
    for (const signedIn of [false, true]) {
      fakeAdapter.on.GET(leaderboardPath).replyWith({
        top: [],
        around: [],
        you: null,
      } satisfies LeaderboardResponse);
      // A signed-in viewer is one of the ranked, when there are any.
      standingIs(ranked === 0 ? null : 1, ranked);

      const view = renderBoard(
        ranked < 20
          ? underTwentyScore
          : signedIn
            ? signedInScore
            : signedOutScore,
        signedIn ? signedInUser : null,
      );
      await act(async () => {});

      isNotNull(view.getByText(emptyWords));
      const text = view.container.textContent!;
      isTrue(!/fills in/.test(text));
      // Only a place the page holds back is said to wait for 20.
      equal(view.queryByText(laterWords) != null, signedIn && ranked === 1);
      equal(/20 people/.test(text), signedIn && ranked === 1);
      cleanup();
      fakeAdapter.reset();
    }
  }
});

test("says nothing of a place to come to a listed viewer, who reads it in their row", async () => {
  fakeAdapter.on.GET(leaderboardPath).replyWith({
    top: [{ place: 2, name: "Marginalia", score: 513 }],
    around: [],
    you: "Marginalia",
  } satisfies LeaderboardResponse);
  standingIs(2, 2);

  const view = renderBoard(underTwentyScore, signedInUser);
  await act(async () => {});

  isNull(view.queryByText(laterWords));
});

test("ISC-182: browser score shows from the first verse while leaderboard still asks for remaining verses to be ranked", async () => {
  const firstVerseScore: ScoreView = {
    state: "ready",
    score: 810,
    rank: null,
    detail: {
      standing: { score: 810, verses: 1, before: null, range: null },
      toRank: 24,
      notSaved: false,
    },
  };
  fakeAdapter.on.GET(leaderboardPath).replyWith({
    top: [{ place: 1, name: "Quillfeather", score: 1242 }],
    around: [],
    you: null,
  } satisfies LeaderboardResponse);

  const guest = renderBoard(firstVerseScore);
  await act(async () => {});
  isNotNull(
    guest.getByText(
      "Signed out, a score is worked out in this browser and is not on the board. To be listed there, sign in, agree to keep your typing, type 24 more verses on a keyboard in Read and choose a name.",
    ),
  );
  cleanup();

  fakeAdapter.reset();
  fakeAdapter.on.GET(leaderboardPath).replyWith({
    top: [{ place: 1, name: "Quillfeather", score: 1242 }],
    around: [],
    you: null,
  } satisfies LeaderboardResponse);
  standingIs(null, 40);

  const member = renderBoard(firstVerseScore, signedInUser);
  await act(async () => {});
  isNotNull(
    member.getByText(
      "To get on the board, type 24 more verses in Read on a keyboard, agree on your account page to keep your keystrokes, and choose a name there.",
    ),
  );
});
