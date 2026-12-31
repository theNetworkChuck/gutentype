import { GutentypePaths, parseDrillAddress } from "@gutentype/content";
import { PageName } from "@gutentype/ink";
import { type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";

/** `/learn/drill`: the drill its address names, from the person's own typing in Read (ISC-198, ISC-199). */
export function DrillPage(): ReactNode {
  const [query] = useSearchParams();
  const address = parseDrillAddress(query);
  return (
    <div
      className="gt-wrap gt-main gt-stack"
      data-gt="learn-drill"
      data-drill={address?.kind}
    >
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
