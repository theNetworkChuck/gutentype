// Loaded for what it does: the first keyboard layout of a new person comes from the browser's language.
import "@keybr/page-practice";
import { views } from "@gutentype/ink/lib/practice-kit.ts";
import { LessonSpeedCounter } from "@gutentype/profile/lib/LessonSpeedCounter.tsx";
import { ResultLoader } from "@keybr/result-loader";
import { ViewSwitch } from "@keybr/widget";
import { LearnMinutes } from "./LearnMinutes.tsx";
import { LearnScreen } from "./LearnScreen.tsx";
import { LessonTenCounter } from "./LessonTenCounter.tsx";

/** The two views of Keybr's practice page, with Learn's own screen as the first. */
const learnViews = { ...views, practice: LearnScreen };

/** The practice as it runs on `/learn`; the swapped Presenter places NextVerseOffer in its bottom row. */
export default function LearnPractice() {
  return (
    <ResultLoader>
      <LessonTenCounter />
      <LessonSpeedCounter />
      <LearnMinutes />
      <ViewSwitch views={learnViews} />
    </ResultLoader>
  );
}
