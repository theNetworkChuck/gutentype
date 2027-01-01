import { useDailyGoal } from "@gutentype/challenge";
import { activePack, GutentypePaths, learnLine } from "@gutentype/content";
import { BandAside, PageName } from "@gutentype/ink";
import { readProgress } from "@gutentype/read";
import { LoadingProgress } from "@keybr/pages-shared";
import { useSettings } from "@keybr/settings";
import {
  lazy,
  type ReactNode,
  type RefObject,
  Suspense,
  useEffect,
  useRef,
  useState,
} from "react";
import { Link } from "react-router";
import { focusPracticeText, withoutTour } from "./helpers.ts";
import * as styles from "./Learn.module.less";
import { type LearnStage, LearnStageContext } from "./stage.ts";

const LearnPractice = lazy(() => import("./LearnPractice.tsx"));

/**
 * `/learn`: what Learn is in one line, one button, and Keybr's practice right under it. Past the letters the line and
 * the button leave, and what is on the page fills the band (ISC-160).
 */
export function LearnPage() {
  return <LearnView practice={<LearnPractice />} />;
}

export function LearnView({ practice }: { readonly practice: ReactNode }) {
  const { settings, updateSettings } = useSettings();
  const practiceRef = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<LearnStage>("letters");
  const startTyping = useStartTyping(practiceRef, stage);
  useDailyGoal(settings, readProgress);

  useEffect(() => {
    if (settings.isNew) {
      updateSettings(withoutTour(settings));
    }
  }, [settings, updateSettings]);

  return (
    <div className={styles.learn} data-gt="learn" data-stage={stage}>
      {stage !== "coach" && <PageName>Learn</PageName>}
      {(stage === "letters" || stage === "settings") && (
        <>
          <BandAside>
            <p>{learnLine(activePack(settings))}</p>
            {stage === "letters" && (
              <button
                type="button"
                className="gt-btn gt-btn--main gt-btn--lg"
                onClick={startTyping}
              >
                Start typing
              </button>
            )}
          </BandAside>
          <div className={styles.phoneNote}>
            <p className="gt-notice" data-gt="phone-note">
              Learn is made for a physical keyboard. On a phone,{" "}
              <Link to={GutentypePaths.read}>Read</Link> works best.
            </p>
          </div>
        </>
      )}
      <div ref={practiceRef} data-gt="practice">
        {settings.isNew ? null : (
          <LearnStageContext value={setStage}>
            <Suspense fallback={<LoadingProgress />}>{practice}</Suspense>
          </LearnStageContext>
        )}
      </div>
    </div>
  );
}

/** Takes the text up, or, pressed while the practice is still loading, does so once it is on the page. */
function useStartTyping(
  practiceRef: RefObject<HTMLElement | null>,
  stage: LearnStage,
): () => void {
  const waiting = useRef<MutationObserver | null>(null);
  // Another stage came in place of the lesson that was asked for, or the page was left.
  useEffect(
    () => () => {
      waiting.current?.disconnect();
    },
    [stage],
  );
  return () => {
    waiting.current?.disconnect();
    const practice = practiceRef.current;
    if (practice == null || focusPracticeText(practice)) return;
    const observer = new MutationObserver(() => {
      if (focusPracticeText(practice)) observer.disconnect();
    });
    observer.observe(practice, { childList: true, subtree: true });
    waiting.current = observer;
  };
}
