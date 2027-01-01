import { type ReactNode, useState } from "react";
import { type BibleView } from "./contract.ts";
import { challengeCopy } from "./copy.ts";

/**
 * On a phone, for someone who has typed no verse yet: where the site works best (ISC-226). It stays until the page is
 * left, so that the first verse typed does not move the line being typed.
 */
export function PhoneNote({ view }: { readonly view: BibleView }): ReactNode {
  const [shown, setShown] = useState(false);
  const isNew = !view.pending && view.count.typed === 0;
  if (isNew && !shown) setShown(true);
  return shown || isNew ? (
    <p className="gt-notice gt-phone-note" data-gt="keyboard-note">
      {challengeCopy.phoneNote}
    </p>
  ) : null;
}
