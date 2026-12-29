import {
  spotId,
  spots,
  type TypedVerse,
  type WeakSpot,
} from "@gutentype/engine";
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
import { type ReactNode, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { AnswerPage } from "./AnswerPage.tsx";
import { LessonPage } from "./LessonPage.tsx";
import { lessonParam } from "./spot-lesson.ts";
import { useKeys } from "./use-keys.ts";
import { useVerseIndex, type VerseIndexState } from "./verse-index.ts";

const { practice: PracticeScreen } = views;

/**
 * Keybr's practice screen until the letters are learned, or while a person types a text of their own; from then on the
 * answer page and the engine's lessons (ISC-156, ISC-157).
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
    <PastLetters lesson={lesson} records={records} />
  ) : (
    <PracticeScreen />
  );
}

function PastLetters({
  lesson,
  records,
}: {
  readonly lesson: ScriptureLesson;
  readonly records: readonly TypedVerse[];
}): ReactNode {
  const verses = useVerseIndex(lesson.corpus.pack);
  const [params] = useSearchParams();
  const wanted = params.get(lessonParam);
  const answer = <AnswerPage records={records} index={verses.index} />;
  return wanted == null ? (
    answer
  ) : (
    <WantedLesson
      key={wanted}
      id={wanted}
      base={lesson}
      records={records}
      verses={verses}
      otherwise={answer}
    />
  );
}

/** The weak spot the address names, as it was when the lesson was opened; the answer page where it is not open. */
function WantedLesson({
  id,
  base,
  records,
  verses,
  otherwise,
}: {
  readonly id: string;
  readonly base: Lesson;
  readonly records: readonly TypedVerse[];
  readonly verses: VerseIndexState;
  readonly otherwise: ReactNode;
}): ReactNode {
  const [spot] = useState<WeakSpot | undefined>(() =>
    spots(records).find((spot) => !spot.closed && spotId(spot.spot) === id),
  );
  return spot != null ? (
    <LessonPage base={base} spot={spot} verses={verses} />
  ) : (
    otherwise
  );
}
