import {
  BibleCounter,
  BibleShelf,
  type BibleView,
  challengeCopy,
  ContinueLink,
  PhoneNote,
  ScoreReadout,
  type ScoreView,
  TodaySide,
  useBibleView,
  useDailyGoal,
  YearCard,
} from "@gutentype/challenge";
import {
  GutentypePaths,
  gutentypeProps,
  siteName,
  translationLabel,
} from "@gutentype/content";
import { readProgress, useHistoryScore } from "@gutentype/read";
import { useSettings } from "@keybr/settings";
import { type ReactNode, useEffect } from "react";
import { Link } from "react-router";
import { useActivePack } from "../pack.ts";

const pendingScore: ScoreView = { state: "pending" };

/** `/`: the whole-Bible challenge, on a phone too (ISC-98, ISC-135). Learn is a link here and lives at `/learn`. */
export function GutentypeHome({
  readScore = useHistoryScore,
}: {
  readonly readScore?: () => ScoreView;
} = {}): ReactNode {
  const view = useBibleView(readProgress, useActivePack());
  const score = readScore();
  const { settings } = useSettings();
  useDailyGoal(settings, readProgress);
  useEffect(() => {
    document.title = `${challengeCopy.title} · ${siteName}`;
  }, []);
  return (
    <HomeView
      view={view}
      score={score}
      year={settings.get(gutentypeProps.year)}
    />
  );
}

/** The counter leads, with the score, Start or Continue and today beside it; then the 66 books, then the way to Learn. */
export function HomeView({
  view,
  score = pendingScore,
  year = "",
}: {
  readonly view: BibleView;
  readonly score?: ScoreView;
  /** Day 1 of Bible in a Year, empty for someone who has not joined. */
  readonly year?: string;
}): ReactNode {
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
          <ScoreReadout view={score} />
          <div className="gt-front__go">
            <ContinueLink view={view} />
            <PhoneNote view={view} />
            <TodaySide />
          </div>
        </div>
      </div>
      <div className="gt-wrap gt-main gt-stack">
        <YearCard view={view} start={year} />
        <BibleShelf view={view} />
        <LearnLink isNew={!view.pending && view.count.typed === 0} />
      </div>
    </div>
  );
}

function LearnLink({ isNew }: { readonly isNew: boolean }): ReactNode {
  return (
    <div className="gt-front__learn" data-gt="learn-link">
      <p>{isNew ? challengeCopy.learnIfNew : challengeCopy.learn}</p>
      <Link className="gt-btn gt-btn--lg" to={GutentypePaths.learn}>
        {isNew ? challengeCopy.startLearn : challengeCopy.openLearn}
      </Link>
    </div>
  );
}
