import { GutentypePaths } from "@gutentype/content/lib/links.ts";
import { clsx } from "clsx";
import { type ReactNode } from "react";
import { Link } from "react-router";
import { formatCount } from "../copy.ts";
import { scoreCopy } from "./copy.ts";
import { type ScoreView } from "./use-score.ts";

// C2 adds the route to GutentypePaths. Keep the contract usable on its own.
const leaderboard =
  "leaderboard" in GutentypePaths
    ? String(GutentypePaths.leaderboard)
    : "/leaderboard";

export type ScoreReadoutProps = {
  /** From useScore(). The server can render "pending" without a router or browser store. */
  readonly view: ScoreView;
  /** Beside the counter, at the side of Learn, or inside Read's band paragraph. */
  readonly size?: "line" | "side" | "inline";
};

/** The number is the current score. Only the rank uses a person's best. */
export function ScoreReadout({
  view,
  size = "line",
}: ScoreReadoutProps): ReactNode {
  const inline = size === "inline";
  const Root = inline ? "span" : "div";
  const score = view.state === "ready" ? view.score : null;
  const detail = detailOf(view);
  return (
    <Root
      className={clsx(
        "gt-score",
        !inline && "gt-bible gt-bible--line",
        size === "side" && "gt-score--side",
      )}
      data-gt="score"
      data-score={score ?? undefined}
      aria-busy={view.state === "pending" || undefined}
    >
      <span className={inline ? undefined : "gt-bible__n"}>
        {score == null ? (
          <b aria-hidden="true">–</b>
        ) : (
          <b>{formatCount(score)}</b>
        )}{" "}
        <span>{scoreCopy.label}</span>
      </span>
      {detail != null && (
        <>
          {" "}
          {inline && <br />}
          <span className={inline ? undefined : "gt-bible__parts"}>
            {detail}
          </span>
        </>
      )}
    </Root>
  );
}

function detailOf(view: ScoreView): ReactNode {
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
      if (rank == null || rank.ranked < 20) return null;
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
            to={leaderboard}
            aria-label={`${place}, ${scoreCopy.leaderboard}`}
          >
            {place}
          </Link>
          {rank.best !== score && (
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
