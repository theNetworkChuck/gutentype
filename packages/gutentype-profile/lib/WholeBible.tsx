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
  Waiting,
} from "@gutentype/challenge";
import { activePack, GutentypePaths } from "@gutentype/content";
import { accountHeader, scorePath } from "@gutentype/engine";
import { Heading } from "@gutentype/ink";
import { readProgress } from "@gutentype/read/lib/progress/store.ts";
import { useHistoryScore } from "@gutentype/read/lib/use-history.ts";
import { usePageData } from "@keybr/pages-shared";
import { request } from "@keybr/request";
import { useSettings } from "@keybr/settings";
import { type ReactNode, useEffect, useState } from "react";
import { Link } from "react-router";
import * as styles from "./profile.module.less";

/**
 * The whole-Bible counter, the Gutentype score (ISC-161), and the breakdown by testament and by book (ISC-99, ISC-108).
 * It reads the verses typed in Read, so the layout and character pickers over Profile's Learn numbers do not touch it.
 */
export function WholeBible({
  readScore = useHistoryScore,
}: {
  readonly readScore?: () => ScoreView;
} = {}): ReactNode {
  const { settings } = useSettings();
  const view = useBibleView(readProgress, activePack(settings));
  const score = readScore();
  const account = usePageData().user?.id ?? null;
  const name = useListedName(account);
  return (
    <section className="gt-stack" data-gt="whole-bible">
      <div className="gt-row">
        <Heading>{challengeCopy.wholeBible}</Heading>
        <BookMarkLegend />
      </div>
      <div className="gt-tally">
        <div className={styles.tallyPair}>
          <BibleCounter view={view} size="line" />
          <div>
            <ScoreReadout view={score} />
            {account != null && (
              // The line keeps its place while the name is asked for, and without one.
              <p className={styles.listed} data-gt="listed-name">
                {name != null && (
                  <>
                    On the leaderboard as <b>{name}</b>{" "}
                    <Link to={GutentypePaths.account}>Change name</Link>
                  </>
                )}
              </p>
            )}
          </div>
        </div>
        <BibleStrip view={view} />
      </div>
      <ByBookList view={view} />
    </section>
  );
}

/** The name a signed-in person is listed under; null without one, or while the server has not said. */
function useListedName(account: string | null): string | null {
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    if (account == null) return;
    const controller = new AbortController();
    void loadListedName(account, controller.signal).then(
      (value) => {
        if (!controller.signal.aborted) setName(value);
      },
      () => {
        // Not known: no line, as for a person without a name.
      },
    );
    return () => {
      controller.abort();
    };
  }, [account]);
  return name;
}

async function loadListedName(
  account: string,
  signal: AbortSignal,
): Promise<string | null> {
  const response = await request
    .GET(scorePath)
    .header(accountHeader, account)
    .signal(signal)
    .send();
  const body = await response.json<unknown>();
  const { name } = (body ?? {}) as Record<string, unknown>;
  if (!response.ok || !(name == null || typeof name === "string")) {
    throw new Error("Invalid score response");
  }
  return name ?? null;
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
