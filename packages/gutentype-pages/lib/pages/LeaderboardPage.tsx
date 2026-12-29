import {
  formatCount,
  ScoreReadout,
  type ScoreView,
  useScore,
} from "@gutentype/challenge";
import { GutentypePaths, leaderboardCopy } from "@gutentype/content";
import {
  leaderboardPath,
  type LeaderboardResponse,
  type LeaderboardRow,
} from "@gutentype/engine";
import { BandAside, Heading, PageName } from "@gutentype/ink";
import { request } from "@keybr/request";
import { clsx } from "clsx";
import { type ReactNode, useEffect, useState } from "react";
import { Link } from "react-router";
import * as styles from "./LeaderboardPage.module.less";

type LoadState =
  | { readonly kind: "loading" }
  | { readonly kind: "error" }
  | { readonly kind: "ready"; readonly data: LeaderboardResponse };

export type LeaderboardPageProps = {
  /** Override for tests; defaults to the live useScore() hook. */
  readonly score?: ScoreView;
};

/**
 * `/leaderboard` (ISC-164, ISC-166): the all-time leaderboard.
 * Lists up to 100 named best scores plus the viewer's own neighbourhood when
 * ranked and named. Shows only place, listed name, and score.
 */
export function LeaderboardPage({ score }: LeaderboardPageProps): ReactNode {
  const liveScore = useScore();
  const scoreView = score ?? liveScore;
  const [state, setState] = useState<LoadState>({ kind: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    void loadLeaderboard(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) {
          setState({ kind: "ready", data });
        }
      },
      () => {
        if (!controller.signal.aborted) {
          setState({ kind: "error" });
        }
      },
    );
    return () => {
      controller.abort();
    };
  }, []);

  const rankedLabel =
    scoreView.state === "ready" &&
    scoreView.rank != null &&
    scoreView.rank.ranked >= 20
      ? `${formatCount(scoreView.rank.ranked)} people`
      : undefined;

  return (
    <div className="gt-wrap gt-main">
      <div className={clsx("gt-stack", styles.board)} data-gt="page">
        <PageName>{leaderboardCopy.title}</PageName>
        <BandAside>
          <ScoreReadout view={scoreView} size="side" />
        </BandAside>
        <Heading label={rankedLabel}>{leaderboardCopy.heading}</Heading>
        <p className="gt-lead">{leaderboardCopy.intro}</p>
        <StandingNotice scoreView={scoreView} state={state} />
        <BoardBody state={state} />
      </div>
    </div>
  );
}

function StandingNotice({
  scoreView,
  state,
}: {
  readonly scoreView: ScoreView;
  readonly state: LoadState;
}): ReactNode {
  if (
    scoreView.state === "ready" &&
    scoreView.rank?.kind === "spread" &&
    scoreView.rank.ranked >= 20
  ) {
    return (
      <div className={clsx("gt-notice", styles.standing)}>
        <span>Nothing about your typing has been sent.</span>
        <Link className="gt-btn" to={GutentypePaths.account}>
          Sign in to be listed
        </Link>
      </div>
    );
  }
  if (
    scoreView.state === "ready" &&
    scoreView.rank?.kind === "account" &&
    state.kind === "ready" &&
    state.data.top.length > 0 &&
    state.data.you == null
  ) {
    return (
      <div className={clsx("gt-notice", styles.standing)}>
        <span>You are ranked, but not listed yet.</span>
        <Link className="gt-btn" to={GutentypePaths.account}>
          Choose a name
        </Link>
      </div>
    );
  }
  return null;
}

function BoardBody({ state }: { readonly state: LoadState }): ReactNode {
  switch (state.kind) {
    case "loading":
      return (
        <p className="gt-notice" role="status" aria-busy="true">
          Loading leaderboard…
        </p>
      );
    case "error":
      return (
        <p className="gt-notice" role="alert">
          The leaderboard is unavailable right now.
        </p>
      );
    case "ready": {
      const { top, around, you } = state.data;
      const topNames = new Set(top.map((row) => row.name.toLowerCase()));
      const extraAround = around.filter(
        (row) => !topNames.has(row.name.toLowerCase()),
      );
      if (top.length === 0 && extraAround.length === 0) {
        return <p className="gt-notice">No scores listed yet.</p>;
      }
      const overlapsTop = around.length !== extraAround.length;
      const lastTop = top[top.length - 1];
      const firstExtra = extraAround[0];
      const showGap =
        lastTop != null &&
        firstExtra != null &&
        !overlapsTop &&
        firstExtra.place > lastTop.place + 1;

      return (
        <ol className={styles.list} aria-label={leaderboardCopy.heading}>
          {top.map((row) => (
            <Row
              key={`top-${row.place}-${row.name}`}
              row={row}
              isYou={you != null && row.name === you}
            />
          ))}
          {showGap && (
            <li className={styles.gap} aria-hidden="true">
              <span>…</span>
            </li>
          )}
          {extraAround.map((row) => (
            <Row
              key={`around-${row.place}-${row.name}`}
              row={row}
              isYou={you != null && row.name === you}
            />
          ))}
        </ol>
      );
    }
  }
}

function Row({
  row,
  isYou,
}: {
  readonly row: LeaderboardRow;
  readonly isYou: boolean;
}): ReactNode {
  return (
    <li
      className={clsx(styles.row, isYou && styles.me)}
      data-you={isYou ? "true" : undefined}
    >
      <span className={styles.place}>{formatCount(row.place)}</span>
      <span className={styles.name}>
        {isYou && <span className="gt-tag">You</span>}
        {row.name}
      </span>
      <span className={styles.score}>{formatCount(row.score)}</span>
    </li>
  );
}

async function loadLeaderboard(
  signal: AbortSignal,
): Promise<LeaderboardResponse> {
  const response = await request.GET(leaderboardPath).signal(signal).send();
  const body = await response.json<unknown>();
  return parseLeaderboard(body);
}

function parseLeaderboard(body: unknown): LeaderboardResponse {
  if (typeof body !== "object" || body == null) {
    throw new Error("Invalid leaderboard response");
  }
  const { top, around, you } = body as Record<string, unknown>;
  if (
    !Array.isArray(top) ||
    !Array.isArray(around) ||
    typeof you === "undefined" ||
    (you != null && typeof you !== "string")
  ) {
    throw new Error("Invalid leaderboard response");
  }
  return {
    top: top.map(parseRow),
    around: around.map(parseRow),
    you: you ?? null,
  };
}

function parseRow(item: unknown): LeaderboardRow {
  if (typeof item !== "object" || item == null) {
    throw new Error("Invalid leaderboard row");
  }
  const { name, score, place } = item as Record<string, unknown>;
  if (
    typeof name !== "string" ||
    typeof score !== "number" ||
    typeof place !== "number"
  ) {
    throw new Error("Invalid leaderboard row");
  }
  return { name, score, place };
}
