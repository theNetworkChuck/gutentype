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
} from "@gutentype/engine";
import { act, cleanup, render } from "@testing-library/react";
import { deepEqual, equal, isNotNull, isNull, isTrue } from "rich-assert";
import { TestProviders } from "../providers.test-helper.tsx";
import { LeaderboardPage } from "./LeaderboardPage.tsx";

afterEach(() => {
  cleanup();
  fakeAdapter.reset();
});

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

function renderBoard(score: ScoreView = signedOutScore) {
  return render(
    <TestProviders path={GutentypePaths.leaderboard}>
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
  isNotNull(view.getByText("No scores listed yet."));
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
  isNotNull(view.getByText("No scores listed yet."));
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

  const view = renderBoard(signedInScore);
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

  const view = renderBoard(signedInScore);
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

  const view = renderBoard(signedInScore);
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
  isNotNull(view.getByText("Nothing about your typing has been sent."));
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

  const view = renderBoard(signedInScore);
  await act(async () => {});

  isNotNull(view.getByText("You are ranked, but not listed yet."));
  equal(
    view.getByRole("link", { name: "Choose a name" }).getAttribute("href"),
    GutentypePaths.account,
  );
  isNull(view.container.querySelector('[data-you="true"]'));
});
