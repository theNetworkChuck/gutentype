import {
  formatCount,
  ScoreReadout,
  type ScoreView,
} from "@gutentype/challenge";
import { GutentypePaths, leaderboardCopy } from "@gutentype/content";
import {
  accountHeader,
  leaderboardPath,
  type LeaderboardResponse,
  type LeaderboardRow,
  scoreMinimum,
  scorePath,
  type ScoreResponse,
  spreadMinimum,
} from "@gutentype/engine";
import { BandAside, Heading, PageName } from "@gutentype/ink";
import { useHistoryScore } from "@gutentype/read";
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
  /** Override for tests; defaults to the live useHistoryScore() hook. */
  readonly score?: ScoreView;
};

/**
 * `/leaderboard` (ISC-164, ISC-166): the all-time leaderboard.
 * Lists up to 100 named best scores plus the viewer's own neighbourhood when
 * ranked and named. Shows only place, listed name, and score.
 */
export function LeaderboardPage({ score }: LeaderboardPageProps): ReactNode {
  const { user } = usePageData();
  const liveScore = useHistoryScore();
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

  const standing = useStanding(user?.id ?? null, scoreView);

  const rankedLabel =
    scoreView.state === "ready" &&
    scoreView.rank != null &&
    scoreView.rank.ranked >= spreadMinimum
      ? `${formatCount(scoreView.rank.ranked)} people`
      : undefined;

  return (
    <div className="gt-wrap gt-main">
      <div className={clsx("gt-stack", styles.board)} data-gt="page">
        <PageName>{leaderboardCopy.title}</PageName>
        <BandAside>
          <ScoreReadout view={scoreView} size="side" />
          {/* The readout shows a place from 20 ranked people; a listed person reads theirs in their row. */}
          {state.kind === "ready" &&
            state.data.you == null &&
            standing?.place != null &&
            standing.ranked < spreadMinimum && (
              <p className={styles.later}>
                Your place shows here once {spreadMinimum} people are ranked.
              </p>
            )}
        </BandAside>
        <Heading label={rankedLabel}>{leaderboardCopy.heading}</Heading>
        <p className="gt-lead">{leaderboardCopy.intro}</p>
        <StandingNotice
          scoreView={scoreView}
          signedIn={signedIn}
          standing={standing}
          state={state}
        />
        <BoardBody scoreView={scoreView} state={state} />
      </div>
    </div>
  );
}

type Standing = Pick<ScoreResponse, "place" | "ranked">;

/**
 * The signed-in person's place as the server has it, whether or not the public ranking has opened; null while it is not
 * known. Asked again when the account's rank arrives, which is after the first upload of keystrokes.
 */
function useStanding(
  owner: string | null,
  scoreView: ScoreView,
): Standing | null {
  const [standing, setStanding] = useState<Standing | null>(null);
  const uploaded =
    scoreView.state === "ready" && scoreView.rank?.kind === "account";
  useEffect(() => {
    if (owner == null) return;
    const controller = new AbortController();
    void loadStanding(owner, controller.signal).then(
      (value) => {
        if (!controller.signal.aborted) setStanding(value);
      },
      () => {
        // Not known: the page asks nothing of the person then.
      },
    );
    return () => {
      controller.abort();
    };
  }, [owner, uploaded]);
  return standing;
}

async function loadStanding(
  owner: string,
  signal: AbortSignal,
): Promise<Standing> {
  const response = await request
    .GET(scorePath)
    .header(accountHeader, owner)
    .signal(signal)
    .send();
  const body = await response.json<unknown>();
  const { place, ranked } = (body ?? {}) as Record<string, unknown>;
  if (
    !response.ok ||
    !(place == null || typeof place === "number") ||
    typeof ranked !== "number"
  ) {
    throw new Error("Invalid score response");
  }
  return { place: place ?? null, ranked };
}

function StandingNotice({
  scoreView,
  signedIn,
  standing,
  state,
}: {
  readonly scoreView: ScoreView;
  readonly signedIn: boolean;
  readonly standing: Standing | null;
  readonly state: LoadState;
}): ReactNode {
  const rank = scoreView.state === "ready" ? scoreView.rank : null;
  const toRank =
    scoreView.state === "ready" ? (scoreView.detail?.toRank ?? 0) : 0;
  const rankNeed =
    toRank === scoreMinimum
      ? `${scoreMinimum} verses`
      : `${toRank} more ${toRank === 1 ? "verse" : "verses"}`;
  let notice: ReactNode = null;
  if (!signedIn) {
    if (scoreView.state === "ready") {
      notice =
        toRank > 0 ? (
          <Notice link="Sign in to be listed">
            Signed out, a score is worked out in this browser and is not on the
            board. To be listed there, sign in, agree to keep your typing, type{" "}
            {rankNeed} on a keyboard in Read and choose a name.
          </Notice>
        ) : (
          <Notice link="Sign in to be listed">
            Signed out, a score is worked out in this browser and is not on the
            board. To be listed there, sign in, agree to keep your typing and
            choose a name.
          </Notice>
        );
    } else if (
      scoreView.state === "waiting" ||
      scoreView.state === "unavailable"
    ) {
      notice = (
        <Notice link="Sign in">
          To be listed, sign in, agree to keep your typing, type {scoreMinimum}{" "}
          verses on a keyboard in Read and choose a name.
        </Notice>
      );
    }
  } else if (state.kind === "ready" && state.data.you == null) {
    if (rank?.kind === "account" || standing?.place != null) {
      notice = (
        <Notice link="Choose a name">
          You are ranked, but not listed yet.
        </Notice>
      );
    } else if (standing != null) {
      notice =
        toRank > 0 && toRank < scoreMinimum ? (
          <Notice link="Go to your account">
            To get on the board, type {rankNeed} in Read on a keyboard, agree on
            your account page to keep your keystrokes, and choose a name there.
          </Notice>
        ) : (
          <Notice link="Go to your account">
            To get on the board, type {scoreMinimum} verses in Read on a
            keyboard, agree on your account page to keep your keystrokes, and
            choose a name there.
          </Notice>
        );
    }
  }

  return notice;
}

function Notice({
  link,
  children,
}: {
  readonly link: string;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <div className={clsx("gt-notice", styles.standing)}>
      <span>{children}</span>
      <Link className="gt-btn" to={GutentypePaths.account}>
        {link}
      </Link>
    </div>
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
        return (
          <p className="gt-notice">
            Nobody is listed yet. To be on the board, a person needs a rank (
            {scoreMinimum} verses typed on a keyboard in Read), an account that
            has agreed to keep its typing, and a name chosen on the account
            page.
          </p>
        );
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
