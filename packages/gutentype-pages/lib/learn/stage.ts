import { createContext, useContext, useLayoutEffect } from "react";

/**
 * What Learn shows: Keybr's lessons for a beginner, or, past the letters, the answer page or a lesson of whole verses;
 * or its settings, which take the place of any of them.
 * The page around the practice reads it to know whose band to draw.
 */
export type LearnStage = "letters" | "answer" | "lesson" | "settings";

export const LearnStageContext = createContext<(stage: LearnStage) => void>(
  () => {},
);

/** Says what is on the page, for as long as it is. */
export function useStage(stage: LearnStage): void {
  const setStage = useContext(LearnStageContext);
  useLayoutEffect(() => {
    setStage(stage);
    return () => {
      setStage("letters");
    };
  }, [setStage, stage]);
}
