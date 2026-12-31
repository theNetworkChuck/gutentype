import { views } from "@gutentype/ink/lib/practice-kit.ts";
import {
  offeredLessonType,
  pastLetters,
  ScriptureLesson,
} from "@gutentype/lesson";
import { KeyboardProvider } from "@keybr/keyboard";
import { type Lesson, lessonProps, LessonType } from "@keybr/lesson";
import { LessonLoader } from "@keybr/lesson-loader";
import { LoadingProgress } from "@keybr/pages-shared";
import { useResults } from "@keybr/result";
import { useSettings } from "@keybr/settings";
import { type ReactNode, useMemo } from "react";
import { CoachPage } from "./CoachPage.tsx";
import { useKeys } from "./use-keys.ts";

const { practice: PracticeScreen } = views;

/**
 * Keybr's practice screen until the letters are learned, or while a person types a text of their own; from then on the
 * coach (ISC-156, ISC-157).
 */
export function LearnScreen(): ReactNode {
  const { settings } = useSettings();
  if (offeredLessonType(settings.get(lessonProps.type)) !== LessonType.GUIDED) {
    return <PracticeScreen />;
  }
  return (
    <KeyboardProvider>
      <LessonLoader>{(lesson) => <Handoff lesson={lesson} />}</LessonLoader>
    </KeyboardProvider>
  );
}

function Handoff({ lesson }: { readonly lesson: Lesson }): ReactNode {
  const { results } = useResults();
  const { records, settled } = useKeys();
  const past = useMemo(
    () => pastLetters(lesson, results, records),
    [lesson, results, records],
  );
  if (!settled) {
    return <LoadingProgress />;
  }
  return past && lesson instanceof ScriptureLesson ? (
    <CoachPage lesson={lesson} records={records} />
  ) : (
    <PracticeScreen />
  );
}
