import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router";
import { ScoreReadout } from "./ScoreReadout.tsx";
import { type ScoreView } from "./use-score.ts";

/** The flow renders the component itself, independent of the store and the number of real accounts. */
export function scoreExamples(): string {
  const ranked: ScoreView = {
    state: "ready",
    score: 515,
    rank: { kind: "account", place: 312, ranked: 2418, best: 548 },
  };
  return renderToStaticMarkup(
    <StaticRouter location="/">
      <div className="gt-band gt-screen">
        <div className="gt-wrap">
          <ScoreReadout view={ranked} size="side" />
          <div className="gt-band__aside">
            <p className="gt-band__stats">
              <ScoreReadout view={ranked} size="inline" />
            </p>
          </div>
        </div>
      </div>
      <div className="gt-main gt-wrap gt-stack">
        <ScoreReadout view={ranked} />
        <ScoreReadout
          view={{
            state: "ready",
            score: 515,
            rank: { kind: "spread", place: 312, ranked: 2418 },
          }}
        />
        <ScoreReadout
          view={{ state: "waiting", remaining: 1, touchOnly: false }}
        />
        <ScoreReadout
          view={{ state: "waiting", remaining: 25, touchOnly: true }}
        />
      </div>
    </StaticRouter>,
  );
}
