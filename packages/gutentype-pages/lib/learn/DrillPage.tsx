import { GutentypePaths } from "@gutentype/content";
import { PageName } from "@gutentype/ink";
import { type ReactNode } from "react";
import { Link } from "react-router";

/** `/learn/drill`: the drill its address names, from the person's own typing in Read (ISC-198, ISC-199). */
export function DrillPage(): ReactNode {
  return (
    <div className="gt-wrap gt-main gt-stack" data-gt="learn-drill">
      <PageName>Drill</PageName>
      <p className="gt-lead">Nothing to show yet.</p>
      <div>
        <Link className="gt-btn" to={GutentypePaths.learn}>
          Back to Learn
        </Link>
      </div>
    </div>
  );
}
