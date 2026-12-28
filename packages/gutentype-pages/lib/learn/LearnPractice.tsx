import { LessonSpeedCounter } from "@gutentype/profile/lib/LessonSpeedCounter.tsx";
import { PracticePage } from "@keybr/page-practice";
import { ResultLoader } from "@keybr/result-loader";
import { LessonTenCounter } from "./LessonTenCounter.tsx";

/** Keybr's practice page as it runs on `/learn`; the swapped Presenter places NextVerseOffer in its bottom row. */
export default function LearnPractice() {
  return (
    <ResultLoader>
      <LessonTenCounter />
      <LessonSpeedCounter />
      <PracticePage />
    </ResultLoader>
  );
}
