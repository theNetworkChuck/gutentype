import { GutentypePaths } from "@gutentype/content";
import { PageName } from "@gutentype/ink";
import { type ReactNode } from "react";
import { Link } from "react-router";

/** `/learn/score`: the rule of the score, and what each verse did to it (ISC-195). */
export function ScorePage(): ReactNode {
  return (
    <div className="gt-wrap gt-main gt-stack" data-gt="learn-score">
      <PageName>Why your score moved</PageName>
      <p className="gt-lead">Nothing to show yet.</p>
      <div>
        <Link className="gt-btn" to={GutentypePaths.learn}>
          Back to Learn
        </Link>
      </div>
    </div>
  );
}
