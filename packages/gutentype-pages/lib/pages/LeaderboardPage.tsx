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
import { usePageData } from "@keybr/pages-shared";
import { request } from "@keybr/request";
import { clsx } from "clsx";
import { type ReactNode, useEffect, useState } from "react";
import { Link } from "react-router";
import * as styles from "./LeaderboardPage.module.less";

type DisplayRow = Omit<LeaderboardRow, "place"> & {
  readonly place: number | null;
};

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
  const { user } = usePageData();
  const liveScore = useScore();
  const scoreView = score ?? liveScore;
  const signedIn =
    user != null ||
    (scoreView.state === "ready" && scoreView.rank?.kind === "account");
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
        <StandingNotice
          scoreView={scoreView}
          signedIn={signedIn}
          state={state}
        />
        <BoardBody scoreView={scoreView} state={state} />
      </div>
    </div>
  );
}

function StandingNotice({
  scoreView,
  signedIn,
  state,
}: {
  readonly scoreView: ScoreView;
  readonly signedIn: boolean;
  readonly state: LoadState;
}): ReactNode {
  const boardShowsTwenty =
    state.kind === "ready" &&
    (state.data.top.length >= 20 ||
      state.data.top.some((row) => row.place >= 20) ||
      state.data.around.some((row) => row.place >= 20));
  const fewerThanTwenty =
    state.kind === "ready" &&
    !boardShowsTwenty &&
    scoreView.state === "ready" &&
    (scoreView.rank == null || scoreView.rank.ranked < 20);

  let standing: ReactNode = null;
  if (!signedIn) {
    if (scoreView.state === "ready") {
      standing = (
        <div className={clsx("gt-notice", styles.standing)}>
          <span>Nothing about your typing has been sent.</span>
          <Link className="gt-btn" to={GutentypePaths.account}>
            Sign in to be listed
          </Link>
        </div>
      );
    } else if (
      scoreView.state === "waiting" ||
      scoreView.state === "unavailable"
    ) {
      standing = (
        <div className={clsx("gt-notice", styles.standing)}>
          <span>
            Sign in to be ranked and choose a name on the leaderboard.
          </span>
          <Link className="gt-btn" to={GutentypePaths.account}>
            Sign in
          </Link>
        </div>
      );
    }
  } else if (
    scoreView.state === "ready" &&
    scoreView.rank?.kind !== "spread" &&
    state.kind === "ready" &&
    state.data.you == null
  ) {
    standing = (
      <div className={clsx("gt-notice", styles.standing)}>
        <span>You are ranked, but not listed yet.</span>
        <Link className="gt-btn" to={GutentypePaths.account}>
          Choose a name
        </Link>
      </div>
    );
  }

  if (!fewerThanTwenty && standing == null) {
    return null;
  }

  return (
    <>
      {fewerThanTwenty && (
        <p className="gt-notice">
          The board fills in once 20 people are ranked.
        </p>
      )}
      {standing}
    </>
  );
}

function BoardBody({
  scoreView,
  state,
}: {
  readonly scoreView: ScoreView;
  readonly state: LoadState;
}): ReactNode {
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
      const hasYouRow =
        you != null &&
        (top.some((row) => row.name === you) ||
          extraAround.some((row) => row.name === you));
      const fallbackYouRow: DisplayRow | null =
        you != null && !hasYouRow && scoreView.state === "ready"
          ? {
              place: scoreView.rank?.place ?? null,
              name: you,
              score:
                scoreView.rank?.kind === "account"
                  ? scoreView.rank.best
                  : scoreView.score,
            }
          : null;
      const appendedAround: readonly DisplayRow[] =
        fallbackYouRow == null ? extraAround : [...extraAround, fallbackYouRow];
      if (top.length === 0 && appendedAround.length === 0) {
        return <p className="gt-notice">No scores listed yet.</p>;
      }
      const overlapsTop = around.length !== extraAround.length;
      const lastTop = top[top.length - 1];
      const firstExtra = appendedAround[0];
      const tiedAtLast =
        lastTop == null
          ? 0
          : top.filter((row) => row.place === lastTop.place).length;
      const coveredPlace =
        lastTop == null
          ? 0
          : Math.max(top.length, lastTop.place - 1 + tiedAtLast);
      const showGap =
        lastTop != null &&
        firstExtra != null &&
        firstExtra.place != null &&
        !overlapsTop &&
        firstExtra.place > coveredPlace + 1;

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
          {appendedAround.map((row) => (
            <Row
              key={`around-${row.place ?? "none"}-${row.name}`}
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
  readonly row: DisplayRow;
  readonly isYou: boolean;
}): ReactNode {
  return (
    <li
      className={clsx(styles.row, isYou && styles.me)}
      data-you={isYou ? "true" : undefined}
    >
      <span className={styles.place}>
        {row.place == null ? "—" : formatCount(row.place)}
      </span>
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
