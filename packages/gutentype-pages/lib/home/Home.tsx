import {
  activePack,
  GutentypePaths,
  homeLine,
  siteName,
} from "@gutentype/content";
import { BandAside, PageName } from "@gutentype/ink";
import { LoadingProgress } from "@keybr/pages-shared";
import { useSettings } from "@keybr/settings";
import {
  lazy,
  type ReactNode,
  Suspense,
  useEffect,
  useRef,
  useState,
} from "react";
import { Link, Navigate, useLocation } from "react-router";
import { focusPracticeText, isPhoneWidth, withoutTour } from "./helpers.ts";
import * as styles from "./Home.module.less";

const HomePractice = lazy(() => import("./HomePractice.tsx"));

/** `/`: what the site is in one line, one button, and Keybr's practice right under it. */
export function GutentypeHome() {
  return <HomeView practice={<HomePractice />} />;
}

export function HomeView({ practice }: { readonly practice: ReactNode }) {
  const { settings, updateSettings } = useSettings();
  const location = useLocation();
  const [phone] = useState(
    () =>
      location.key === "default" &&
      typeof window !== "undefined" &&
      // The screen width too (0 means unknown): before the viewport meta applies a phone reports 980px.
      isPhoneWidth(
        Math.min(window.innerWidth, window.screen?.width || Infinity),
      ),
  );
  const practiceRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (settings.isNew) {
      updateSettings(withoutTour(settings));
    }
  }, [settings, updateSettings]);

  useEffect(() => {
    document.title = `${siteName}: typing practice`;
  }, []);

  if (phone) {
    // A phone that lands here goes to Read; Learn stays desktop-first (ISC-43).
    return <Navigate to={GutentypePaths.read} replace={true} />;
  }

  return (
    <div className={styles.home} data-gt="home">
      <PageName>Learn</PageName>
      <BandAside>
        <p>{homeLine(activePack(settings))}</p>
        <button
          type="button"
          className="gt-btn gt-btn--main gt-btn--lg"
          onClick={() => {
            focusPracticeText(practiceRef.current);
          }}
        >
          Start typing
        </button>
      </BandAside>
      <div className={styles.phoneNote}>
        <p className="gt-notice" data-gt="phone-note">
          Learn is made for a physical keyboard. On a phone,{" "}
          <Link to={GutentypePaths.read}>Read</Link> works best.
        </p>
      </div>
      <div ref={practiceRef} data-gt="practice">
        {settings.isNew ? null : (
          <Suspense fallback={<LoadingProgress />}>{practice}</Suspense>
        )}
      </div>
    </div>
  );
}
