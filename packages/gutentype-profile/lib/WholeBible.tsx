import {
  BibleCounter,
  BookMarkLegend,
  ByBookList,
  challengeCopy,
  useBibleView,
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
        <Heading>{challengeCopy.title}</Heading>
        <BookMarkLegend />
      </div>
      <BibleCounter view={view} size="line" />
      <ByBookList view={view} />
    </section>
  );
}
