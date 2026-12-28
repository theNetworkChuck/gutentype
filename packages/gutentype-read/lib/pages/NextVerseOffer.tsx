import { useBibleView, versePath } from "@gutentype/challenge";
import { Sym } from "@gutentype/ink";
import { clsx } from "clsx";
import { memo, type ReactNode } from "react";
import { Link } from "react-router";
import { readCopy } from "../copy.ts";
import { readProgress } from "../progress/store.ts";
import * as styles from "../Read.module.less";
import { usePack } from "./parts.tsx";

/**
 * One click from Learn to the verse the front page's Start or Continue names (ISC-38, ISC-102); nothing while that is not
 * known or once the whole Bible is typed. The Shell lane places it on the practice screen, which draws again on every
 * key: this part does not.
 */
export const NextVerseOffer = memo(function NextVerseOffer(): ReactNode {
  const { next, pending } = useBibleView(readProgress, usePack());
  if (pending || next == null) return null;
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
