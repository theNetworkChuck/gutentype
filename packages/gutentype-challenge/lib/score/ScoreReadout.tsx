import { GutentypePaths } from "@gutentype/content/lib/links.ts";
import { keysAgreement } from "@gutentype/engine";
import { clsx } from "clsx";
import { type ReactNode } from "react";
import { Link } from "react-router";
import { formatCount } from "../copy.ts";
import { accountOfPage } from "../days/store.ts";
import { scoreCopy } from "./copy.ts";
import { type ScoreView } from "./use-score.ts";

export type ScoreReadoutProps = {
  /** From useScore(). The server can render "pending" without a router or browser store. */
  readonly view: ScoreView;
  /** Beside the counter, at the side of Learn, or inside Read's band paragraph. */
  readonly size?: "line" | "side" | "inline";
  /** Learn's answer screen leaves the best out (ISC-160). */
  readonly showBest?: boolean;
  /** Where this person can agree to keep their keystrokes: the line on the same page, or the card on Account. */
  readonly keysAt?: "line" | "account";
};

/** The number is the current score. Only the rank uses a person's best. */
export function ScoreReadout({
  view,
  size = "line",
  showBest = true,
  keysAt = "account",
}: ScoreReadoutProps): ReactNode {
  const inline = size === "inline";
  const Root = inline ? "span" : "div";
  const score = view.state === "ready" ? view.score : null;
  const detail = detailOf(view, showBest, keysAt);
  return (
    <Root
      className={clsx("gt-score", !inline && `gt-score--${size}`)}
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
      {inline ? (
        // Read keeps the typed line in the middle, so inside its words nothing is held or rewrapped.
        detail != null && (
          <>
            {" "}
            <br />
            <span>{detail}</span>
          </>
        )
      ) : (
        // Drawn in every state, so the readout keeps its height while the score and the rank arrive.
        <>
          {" "}
          <span className="gt-score__parts">{detail}</span>
        </>
      )}
    </Root>
  );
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
      const { rank, score } = view;
      if (rank == null) return unranked(keysAt);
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
              ·{" "}
              <span className="gt-score__best">
                {scoreCopy.best(rank.best)}
              </span>
            </>
          )}
        </>
      );
    }
  }
}
