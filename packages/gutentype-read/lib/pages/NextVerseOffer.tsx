import { findNextVerse, useBibleView, versePath } from "@gutentype/challenge";
import { featuredBookId } from "@gutentype/content";
import { Sym } from "@gutentype/ink";
import { clsx } from "clsx";
import { memo, type ReactNode } from "react";
import { Link } from "react-router";
import { readCopy } from "../copy.ts";
import { readProgress } from "../progress/store.ts";
import * as styles from "../Read.module.less";
import { bookRows, usePack } from "./parts.tsx";

/**
 * One click from Learn to the next untyped verse of John (ISC-38), the one John's own page names; nothing while progress
 * loads, when it could not be read, or once John is finished. The Shell lane places it on the practice screen, which
 * draws again on every key: this part does not.
 */
export const NextVerseOffer = memo(function NextVerseOffer(): ReactNode {
  const pack = usePack();
  // Follows the verses of every translation.
  const { complete } = useBibleView(readProgress, pack);
  if (!complete) return null;
  const next = findNextVerse(bookRows(featuredBookId), pack);
  if (next?.book.id !== featuredBookId) return null;
  const { book, chapter, verse } = next;
  return (
    <Link
      className={clsx("gt-btn", styles.offer)}
      to={versePath(book.id, chapter, verse)}
      data-gt="next-verse-offer"
    >
      {readCopy.nextVerse(book.name, chapter, verse)}
      <Sym name="right" />
    </Link>
  );
});
