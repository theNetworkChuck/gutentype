import { GutentypePaths } from "@gutentype/content";
import { PageName, Sym } from "@gutentype/ink";
import { type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { readCopy } from "../copy.ts";
import { parseShareCard } from "../share/card.ts";
import { ShareCardView } from "../share/ShareCardView.tsx";
import { Page } from "./parts.tsx";

/** `/share?pack&book&wpm&acc&date`: someone's finished-book card, drawn from the URL's own fields (ISC-18). */
export function SharePage(): ReactNode {
  const [params] = useSearchParams();
  const card = parseShareCard(params);
  return (
    <Page>
      <nav className="gt-crumbs" aria-label="Breadcrumb">
        <Link to={GutentypePaths.read}>
          <Sym name="left" />
          {readCopy.indexTitle}
        </Link>
      </nav>
      <PageName>{readCopy.shareTitle}</PageName>
      {card != null ? (
        <ShareCardView card={card} />
      ) : (
        <>
          <p className="gt-lead">{readCopy.shareInvalid}</p>
          <div>
            <Link className="gt-btn gt-btn--lg" to={GutentypePaths.read}>
              {readCopy.typeABook}
            </Link>
          </div>
        </>
      )}
    </Page>
  );
}
