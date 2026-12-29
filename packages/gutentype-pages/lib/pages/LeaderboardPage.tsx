import { leaderboardCopy } from "@gutentype/content";
import { Heading, PageName } from "@gutentype/ink";

/** Stub for 4i (ISC-164): the all-time leaderboard before anyone is listed. */
export function LeaderboardPage() {
  return (
    <div className="gt-wrap gt-main gt-stack" data-gt="page">
      <PageName>{leaderboardCopy.title}</PageName>
      <Heading>{leaderboardCopy.heading}</Heading>
      <p className="gt-lead">{leaderboardCopy.intro}</p>
      <p className="gt-notice">No scores listed yet.</p>
    </div>
  );
}
