import {
  BibleCounter,
  BibleStrip,
  BookMarkLegend,
  ByBookList,
  challengeCopy,
  formatCount,
  ScoreReadout,
  type ScoreView,
  useBibleView,
  useScore,
  Waiting,
} from "@gutentype/challenge";
import { activePack } from "@gutentype/content";
import { Heading } from "@gutentype/ink";
import { readProgress } from "@gutentype/read/lib/progress/store.ts";
import { useSettings } from "@keybr/settings";
import { type ReactNode } from "react";
import * as styles from "./profile.module.less";

/**
 * The whole-Bible counter, the Gutentype score (ISC-161), and the breakdown by testament and by book (ISC-99, ISC-108).
 * It reads the verses typed in Read, so the layout and character pickers over Profile's Learn numbers do not touch it.
 */
export function WholeBible({
  readScore = useScore,
}: {
  readonly readScore?: () => ScoreView;
} = {}): ReactNode {
  const { settings } = useSettings();
  const view = useBibleView(readProgress, activePack(settings));
  const score = readScore();
  return (
    <section className="gt-stack" data-gt="whole-bible">
      <div className="gt-row">
        <Heading>{challengeCopy.wholeBible}</Heading>
        <BookMarkLegend />
      </div>
      <div className="gt-tally">
        <div className={styles.tallyPair}>
          <BibleCounter view={view} size="line" />
          <ScoreReadout view={score} />
        </div>
        <BibleStrip view={view} />
      </div>
      <ByBookList view={view} />
    </section>
  );
}

/** The whole Bible's number as the band says it, before the Learn numbers. */
export function VersesTyped(): ReactNode {
  const { settings } = useSettings();
  const view = useBibleView(readProgress, activePack(settings));
  const { count, pending } = view;
  return pending ? (
    <Waiting view={view} />
  ) : (
    <>
      <b>{formatCount(count.typed)}</b>{" "}
      {challengeCopy.ofTotalTyped(count.total)}
    </>
  );
}
