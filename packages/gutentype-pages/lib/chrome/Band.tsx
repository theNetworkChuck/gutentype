import {
  GutentypePaths,
  type Pack,
  readBookPath,
  translationLabel,
} from "@gutentype/content";
import { BandSlot } from "@gutentype/ink";
import { type PageInfo, Pages } from "@keybr/pages-shared";
import { type ReactNode } from "react";
import { useIntl } from "react-intl";
import { Link, useParams } from "react-router";
import { useActivePack } from "../pack.ts";

/** Gutentype's own pages by the path their route has. A book's and a chapter's name come from the translation. */
const names: Readonly<Record<string, string>> = {
  [GutentypePaths.learn]: "Learn",
  [GutentypePaths.learnScore]: "Why your score moved",
  [GutentypePaths.learnDrill]: "Drill",
  [GutentypePaths.leaderboard]: "Leaderboard",
  [GutentypePaths.year]: "Bible in a Year",
  [GutentypePaths.read]: "Read",
  [GutentypePaths.share]: "Finished",
  [GutentypePaths.translations]: "Translations",
  [GutentypePaths.privacy]: "Privacy",
  [GutentypePaths.donate]: "Donate",
  [GutentypePaths.help]: "Help",
  [GutentypePaths.account]: "Account",
};

/** Keybr's pages that stay, named by Keybr in the reader's language. */
const keybrPages: readonly PageInfo[] = [
  Pages.profile,
  Pages.typingTest,
  Pages.layouts,
];

/**
 * The dark band under the top bar: where you are, and whatever the page adds through `<BandAside>`. The front page draws
 * its own, with the counter in it.
 */
export function GutentypeBand({ path }: { readonly path: string }): ReactNode {
  const { formatMessage } = useIntl();
  const pack = useActivePack();
  const params = useParams();
  if (path === GutentypePaths.home) {
    return null;
  }
  const label = translationLabel(pack);
  const { kicker, title } = bookBand(pack, params) ?? {
    kicker: null,
    title: names[path] ?? keybrName(path) ?? "Page not found.",
  };
  return (
    <header className="gt-band gt-screen" data-gt="band">
      <div className="gt-wrap">
        <div>
          <p className="gt-kicker">
            {kicker}
            {label}
          </p>
          <h1 className="gt-band__title">{title}</h1>
        </div>
        <BandSlot />
      </div>
    </header>
  );

  function keybrName(path: string): string | null {
    const page = keybrPages.find((page) => page.path === path);
    return page != null ? formatMessage(page.link.label) : null;
  }
}

/** `/read/john` is "John" and `/read/john/1` is "John 1", each with the way back up. */
function bookBand(
  pack: Pack,
  { book: bookId, chapter }: Readonly<{ book?: string; chapter?: string }>,
): { readonly kicker: ReactNode; readonly title: string } | null {
  const book = bookId != null ? pack.book(bookId) : null;
  if (book == null) {
    return null;
  }
  return {
    title: chapter != null ? `${book.name} ${chapter}` : book.name,
    kicker: (
      <>
        <Link to={GutentypePaths.read}>Read</Link>
        {chapter != null && (
          <>
            {" / "}
            <Link to={readBookPath(book.id)}>{book.name}</Link>
          </>
        )}
        {" · "}
      </>
    ),
  };
}
