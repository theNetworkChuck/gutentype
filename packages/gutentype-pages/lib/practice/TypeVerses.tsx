import { Progress } from "@gutentype/ink/lib/practice-kit.ts";
import { type VerseLesson } from "@gutentype/lesson";
import { Controller } from "@keybr/page-practice/lib/practice/Controller.tsx";
import { type Result, useResults } from "@keybr/result";
import { type ReactNode, useCallback, useEffect, useMemo, useRef } from "react";
import { focusPracticeText } from "../learn/helpers.ts";
import { LessonCount } from "../learn/lesson-count.ts";

/**
 * Keybr's practice on the lesson's verses, each a text of its own, so a pause starts one verse over and not four. A
 * finished verse is one of the person's Learn results, as any lesson is; Read's rows and record never hear of it
 * (ISC-155). The anonymous speed count is of the whole lesson, not of each verse (ISC-76).
 */
export function TypeVerses({
  lesson,
  onFinish,
}: {
  readonly lesson: VerseLesson;
  readonly onFinish: () => void;
}): ReactNode {
  const { appendResults } = useResults();
  const { progress, count } = useMemo(
    () => ({
      progress: new Progress(lesson.settings, lesson),
      count: new LessonCount(),
    }),
    [lesson],
  );
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    focusPracticeText(root.current);
  }, []);
  // Keybr's Controller calls the latest one, and draws again when it changes: only when a verse ends, never on a key.
  const onResult = useCallback(
    (result: Result) => {
      const done = lesson.finishVerse();
      count.add(result, done);
      if (result.validate()) {
        appendResults([result]);
      }
      if (done) {
        onFinish();
      }
    },
    [lesson, count, appendResults, onFinish],
  );
  return (
    <div ref={root}>
      <Controller progress={progress} onResult={onResult} />
    </div>
  );
}
