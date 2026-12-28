import {
  BibleCounter,
  BibleShelf,
  type BibleView,
  challengeCopy,
  ContinueLink,
  useBibleView,
} from "@gutentype/challenge";
import { GutentypePaths, siteName, translationLabel } from "@gutentype/content";
import { readProgress } from "@gutentype/read";
import { type ReactNode, useEffect } from "react";
import { Link } from "react-router";
import { useActivePack } from "../pack.ts";

/** `/`: the whole-Bible challenge, on a phone too (ISC-98, ISC-135). Learn is a link here and lives at `/learn`. */
export function GutentypeHome(): ReactNode {
  const view = useBibleView(readProgress, useActivePack());
  useEffect(() => {
    document.title = `${challengeCopy.title} · ${siteName}`;
  }, []);
  return <HomeView view={view} />;
}

/** The counter leads, with Start or Continue beside it; then the 66 books on their shelves, then the way to Learn. */
export function HomeView({ view }: { readonly view: BibleView }): ReactNode {
  return (
    <div data-gt="home">
      <div className="gt-band gt-screen" data-gt="band">
        <div className="gt-wrap gt-front">
          <div className="gt-front__count">
            <h1 className="gt-kicker">{challengeCopy.title}</h1>
            <BibleCounter view={view} />
            <p className="gt-front__pack">
              {translationLabel(view.count.pack)}
            </p>
          </div>
          <div className="gt-front__go">
            <ContinueLink view={view} />
          </div>
        </div>
      </div>
      <div className="gt-wrap gt-main gt-stack">
        <BibleShelf view={view} />
        <LearnLink isNew={!view.pending && view.count.typed === 0} />
      </div>
    </div>
  );
}

function LearnLink({ isNew }: { readonly isNew: boolean }): ReactNode {
  return (
    <div className="gt-front__learn" data-gt="learn-link">
      <p>
        {isNew && "Can’t touch-type yet? "}
        Learn teaches the keys a few at a time, with words from the Bible.
      </p>
      <Link className="gt-btn gt-btn--lg" to={GutentypePaths.learn}>
        {isNew ? "Start with Learn" : "Open Learn"}
      </Link>
    </div>
  );
}
