import {
  BibleCounter,
  BibleStrip,
  BookMarkLegend,
  ByBookList,
  challengeCopy,
  formatCount,
  useBibleView,
  Waiting,
} from "@gutentype/challenge";
import { activePack } from "@gutentype/content";
import { Heading } from "@gutentype/ink";
import { readProgress } from "@gutentype/read/lib/progress/store.ts";
import { useSettings } from "@keybr/settings";
import { type ReactNode } from "react";

/**
 * The whole-Bible counter and its breakdown by testament and by book (ISC-99, ISC-108). It reads the verses typed in
 * Read, so the layout and character pickers over Profile's Learn numbers do not touch it.
 */
export function WholeBible(): ReactNode {
  const { settings } = useSettings();
  const view = useBibleView(readProgress, activePack(settings));
  return (
    <section className="gt-stack" data-gt="whole-bible">
      <div className="gt-row">
        <Heading>{challengeCopy.wholeBible}</Heading>
        <BookMarkLegend />
      </div>
      <div className="gt-tally">
        <BibleCounter view={view} size="line" />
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
