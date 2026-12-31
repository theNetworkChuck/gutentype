import { GutentypePaths } from "@gutentype/content/lib/links.ts";
import { keysAgreement, type ScoreStanding } from "@gutentype/engine";
import { clsx } from "clsx";
import { type ReactNode } from "react";
import { Link } from "react-router";
import { formatCount } from "../copy.ts";
import { accountOfPage } from "../days/store.ts";
import { scoreCopy } from "./copy.ts";
import { type ScoreView } from "./use-score.ts";

export type ScoreReadoutProps = {
  /** From useHistoryScore() or useScore(history). The server can render "pending" without a router or browser store. */
  readonly view: ScoreView;
  /** Beside the counter, at the side of Learn, or inside Read's band paragraph. */
  readonly size?: "line" | "side" | "inline";
  /** Learn's coach note leaves the best out (ISC-184). */
  readonly showBest?: boolean;
  /** Where this person can agree to keep their keystrokes: the line on the same page, or the card on Account. */
  readonly keysAt?: "line" | "account";
  /** Only the number and its label, on the page that "Why it moved" leads to. */
  readonly alone?: boolean;
};

/** The number is the current score. Only the rank uses a person's best. */
export function ScoreReadout({
  view,
  size = "line",
  showBest = true,
  keysAt = "account",
  alone = false,
}: ScoreReadoutProps): ReactNode {
  const inline = size === "inline";
  const Root = inline ? "span" : "div";
  const score = view.state === "ready" ? view.score : null;
  // A score that cannot be read says so even there.
  const bare = alone && view.state !== "unavailable";
  const detail = bare ? null : detailOf(view, showBest, keysAt);
  const holds = size === "side" && keysAt === "line" && rankWraps();
  return (
    <Root
      className={clsx(
        "gt-score",
        !inline && `gt-score--${size}`,
        holds && "gt-score--holds",
      )}
      data-gt="score"
      data-score={score ?? undefined}
      aria-busy={view.state === "pending" || undefined}
    >
      <span className={inline ? undefined : "gt-score__n"}>
        {score == null ? (
          <b aria-hidden="true">–</b>
        ) : (
          <b>{formatCount(score)}</b>
        )}{" "}
        <span>{scoreCopy.label}</span>
      </span>
      {inline
        ? // Read keeps the typed line in the middle, so inside its words nothing is held or rewrapped.
          detail != null && (
            <>
              {" "}
              <br />
              <span>{detail}</span>
            </>
          )
        : // Drawn in every state, so the readout keeps its height while the score and the rank arrive.
          !bare && (
            <>
              {" "}
              <span className="gt-score__parts">{detail}</span>
            </>
          )}
    </Root>
  );
}

function formatDay(at: number, today: number = Date.now()): string {
  const day = new Date(at);
  return day.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(day.getFullYear() !== new Date(today).getFullYear() && {
      year: "numeric",
    }),
  });
}

function standingSummary(standing: ScoreStanding): ReactNode {
  if (standing.before == null) {
    return (
      <span data-gt="score-verses">
        {scoreCopy.fromVerses(standing.verses)}
      </span>
    );
  }
  const by = standing.score - standing.before.score;
  const dir = by > 0 ? "up" : by < 0 ? "down" : "same";
  const words = by === 0 ? "no change" : `${dir} ${formatCount(Math.abs(by))}`;
  const since = `${words} since ${formatDay(standing.before.finishedAt)}`;
  const move = (
    <span className="gt-score__move" data-gt="score-move" data-way={dir}>
      {dir === "same" ? (
        <span className="gt-score__dash" aria-hidden="true" />
      ) : (
        <span className="gt-sym" data-sym={dir} aria-hidden="true" />
      )}
      {since}
    </span>
  );
  if (standing.verses < 100) {
    return (
      <>
        {move} ·{" "}
        <span data-gt="score-verses">
          {scoreCopy.fromVerses(standing.verses)}
        </span>
      </>
    );
  }
  return move;
}

/**
 * A signed-in person gets no rank while their keystrokes are only in the browser (ISC-204): say so and point at where to
 * change that.
 */
function unranked(keysAt: "line" | "account"): ReactNode {
  const account = accountOfPage();
  if (account == null || keysAgreement.has(account.id)) return null;
  return (
    <span data-gt="score-unranked">
      Not ranked: your keystrokes are not saved.{" "}
      {keysAt === "line" ? (
        // The line is further down this same page.
        <a href="#keys">Save them below</a>
      ) : (
        <Link to={GutentypePaths.account}>Save them on Account</Link>
      )}
    </span>
  );
}

/** Signed out, or signed in and not agreed: what stands in the rank's place takes two lines on Learn. */
function rankWraps(): boolean {
  const account = accountOfPage();
  return account == null || !keysAgreement.has(account.id);
}

function rankDetail(
  view: Extract<ScoreView, { state: "ready" }>,
  showBest: boolean,
  keysAt: "line" | "account",
): ReactNode {
  const { rank, score, detail } = view;
  if (rank == null) {
    const notice = unranked(keysAt);
    if (notice != null) return notice;
    if (detail != null && detail.toRank > 0) {
      return (
        <span data-gt="score-to-rank">{scoreCopy.toRank(detail.toRank)}</span>
      );
    }
    return null;
  }
  if (rank.ranked < 20) return null;
  if (rank.kind === "spread") {
    return (
      <>
        <span className="gt-score__estimate">
          {scoreCopy.wouldBe(rank.place, rank.ranked)}
        </span>{" "}
        <Link to={GutentypePaths.account}>{scoreCopy.signIn}</Link>
      </>
    );
  }
  const place = scoreCopy.place(rank.place, rank.ranked);
  return (
    <>
      <Link
        to={GutentypePaths.leaderboard}
        aria-label={`${place}, ${scoreCopy.leaderboard}`}
      >
        {place}
      </Link>
      {showBest && rank.best !== score && (
        <>
          {" "}
          · <span className="gt-score__best">{scoreCopy.best(rank.best)}</span>
        </>
      )}
    </>
  );
}

function detailOf(
  view: ScoreView,
  showBest: boolean,
  keysAt: "line" | "account",
): ReactNode {
  switch (view.state) {
    case "pending":
      return <span className="gt-wait">{scoreCopy.pending}</span>;
    case "unavailable":
      return scoreCopy.unavailable;
    case "waiting":
      return view.touchOnly
        ? scoreCopy.keyboard(view.remaining)
        : scoreCopy.waiting(view.remaining);
    case "ready": {
      const rankPart = rankDetail(view, showBest, keysAt);
      if (view.detail == null) return rankPart;
      const standingPart =
        view.detail.standing != null
          ? standingSummary(view.detail.standing)
          : null;
      return (
        <>
          {standingPart != null && (
            <>
              {standingPart}
              <br />
            </>
          )}
          <Link to={GutentypePaths.learnScore} data-gt="score-why">
            {scoreCopy.why}
          </Link>
          {rankPart != null && (
            <>
              <br />
              {rankPart}
            </>
          )}
        </>
      );
    }
  }
}
