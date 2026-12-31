import { PageDataContext } from "@keybr/pages-shared";
import { type ReactNode, useContext, useEffect, useState } from "react";
import { holdsAccountRows } from "./local.ts";
import { pageOwner } from "./store.ts";

/**
 * Signed out, in a browser that also holds an account's verses: why they are not on the page (ISC-205). It promises
 * the reader nothing, because the account may be somebody else's, or deleted in another browser.
 */
export function AccountVersesLine(): ReactNode {
  useContext(PageDataContext); // Re-render under a new page data (sign-in).
  const signedOut = pageOwner() == null;
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!signedOut) return;
    let live = true;
    holdsAccountRows().then(
      (held) => {
        if (live) setHeld(held);
      },
      () => {}, // Storage that does not answer has nothing to say.
    );
    return () => {
      live = false;
    };
  }, [signedOut]);
  return signedOut && held ? (
    <p className="gt-notice" data-gt="account-verses">
      This browser holds verses for an account. They show when that account
      signs in.
    </p>
  ) : null;
}
