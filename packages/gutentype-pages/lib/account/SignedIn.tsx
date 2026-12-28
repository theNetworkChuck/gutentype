import { goalCopy, type Leaving, useDays } from "@gutentype/challenge";
import { Heading } from "@gutentype/ink";
import { type UserDetails } from "@keybr/pages-shared";
import { clsx } from "clsx";
import { useEffect, useRef, useState } from "react";
import * as styles from "./account.module.less";
import {
  type AccountService,
  consentSentence,
  forget,
  notDeleted,
  syncMarkKey,
} from "./signin.ts";

/**
 * Signed in: who you are, sign out, delete the account (ISC-24), and the one Read merge after signing in. A person who
 * agreed to the sentence before it named days and minutes reads it here, and sends no day until they agree (ISC-131).
 */
export function SignedIn({
  user,
  service,
}: {
  readonly user: UserDetails;
  readonly service: AccountService;
}) {
  useFirstSync(user.id, service);
  const { unasked, moved, pending } = useDays(service.days);
  const [busy, setBusy] = useState(false);
  /** "refused": the server did not take this page's word for whose account to delete, and deleted nothing. */
  const [leaving, setLeaving] = useState<Leaving | "refused" | null>(null);
  /** Where to go once the person has read that the browser kept its copy. */
  const [next, setNext] = useState<string | null>(null);

  const go = (left: Leaving, url: string) => {
    if (left === "erase again") setNext(url);
    else service.goTo(url);
  };
  const signOut = async (anyway: boolean) => {
    setBusy(true);
    try {
      const left = await service.days.leave({ send: true, anyway });
      if (left === "left" || left === "erase again") {
        forget(syncMarkKey(user.id));
        go(left, "/auth/logout");
      } else {
        setLeaving(left);
      }
    } finally {
      setBusy(false);
    }
  };
  const deleteAccount = async () => {
    if (
      !service.confirm(
        "Delete your account and everything kept with it? This cannot be undone.",
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      await service.deleteAccount(user.id);
    } catch (error: unknown) {
      setBusy(false);
      if ((error as { status?: number } | null)?.status === 409) {
        setLeaving("refused");
      } else {
        window.alert("The account could not be deleted. Try again.");
      }
      return;
    }
    forget(syncMarkKey(user.id));
    service.forgetDays(user.id);
    go(await service.days.leave({ send: false }), "/");
  };

  if (next != null) {
    return (
      <section
        className={clsx("gt-card", styles.card)}
        data-gt="days-left-behind"
        role="alert"
      >
        <p className="gt-notice">{goalCopy.eraseAgain}</p>
        <div className={styles.actions}>
          <button
            className="gt-btn gt-btn--main"
            type="button"
            onClick={() => {
              service.goTo(next);
            }}
          >
            Continue
          </button>
        </div>
      </section>
    );
  }

  if (moved || leaving === "moved" || leaving === "refused") {
    return (
      <section
        className={clsx("gt-card", styles.card)}
        data-gt="account-moved"
        role="alert"
      >
        <Heading small={true}>{goalCopy.movedTitle}</Heading>
        <p className="gt-notice">
          {leaving === "refused" && `${notDeleted} `}
          {goalCopy.moved(user.email)}
        </p>
        <div className={styles.actions}>
          <button
            className="gt-btn gt-btn--main"
            type="button"
            onClick={() => {
              service.goTo("/account");
            }}
          >
            {goalCopy.reload}
          </button>
        </div>
      </section>
    );
  }

  return (
    <div className="gt-stack">
      <section className={clsx("gt-card", styles.card)}>
        <p className="gt-lead">
          Signed in as <strong>{user.email}</strong>.
        </p>
        <p className={styles.copy}>
          Your settings, lesson statistics
          {unasked === false
            ? ", reading progress and typing days"
            : " and reading progress"}{" "}
          are kept with your account, so they follow you to your other devices.
          {unasked == null && !pending && ` ${goalCopy.notKnown}`}
        </p>
        {leaving != null && leaving in goalCopy.unsent ? (
          <div className="gt-stack" data-gt="days-unsent" role="alert">
            <p className="gt-notice">
              {goalCopy.unsent[leaving as keyof typeof goalCopy.unsent]}{" "}
              {unasked === true
                ? goalCopy.ifYouSignOutUnasked
                : goalCopy.ifYouSignOut}
            </p>
            <div className={styles.actions}>
              <button
                className="gt-btn gt-btn--main"
                type="button"
                disabled={busy}
                onClick={() => {
                  setLeaving(null);
                }}
              >
                {goalCopy.stay}
              </button>
              <button
                className={clsx("gt-btn", styles.danger)}
                type="button"
                disabled={busy}
                onClick={() => {
                  void signOut(true);
                }}
              >
                {goalCopy.signOutAnyway}
              </button>
            </div>
          </div>
        ) : (
          <div className={styles.actions}>
            <button
              className="gt-btn"
              type="button"
              disabled={busy}
              onClick={() => {
                void signOut(false);
              }}
            >
              Sign out
            </button>
          </div>
        )}
      </section>

      {unasked === true && (
        <section
          className={clsx("gt-card", styles.card)}
          data-gt="days-sentence"
        >
          <Heading small={true}>{goalCopy.askTitle}</Heading>
          <p className="gt-notice">{consentSentence}</p>
          <p className={styles.copy}>{goalCopy.askNow}</p>
          <div className={styles.actions}>
            <button
              className="gt-btn gt-btn--main"
              type="button"
              onClick={() => {
                void service.days.agree();
              }}
            >
              {goalCopy.agree}
            </button>
          </div>
        </section>
      )}

      <section className={clsx("gt-card gt-card--plain", styles.card)}>
        <Heading small={true}>Delete account</Heading>
        <p className={styles.copy}>
          Deleting your account removes it and everything kept with it from our
          server.
        </p>
        <div className={styles.actions}>
          <button
            className={clsx("gt-btn", styles.danger)}
            type="button"
            disabled={busy}
            onClick={() => {
              void deleteAccount();
            }}
          >
            Delete account
          </button>
        </div>
      </section>
    </div>
  );
}

/** Runs `syncReadProgress()` once per sign-in in this browser (CONTRACTS § 2, first sign-in merge). */
function useFirstSync(userId: string, service: AccountService) {
  const started = useRef(false);
  useEffect(() => {
    const key = syncMarkKey(userId);
    if (started.current || remembered(key)) return;
    started.current = true;
    service
      .syncReadProgress()
      .then(() => {
        remember(key);
      })
      .catch(() => {
        started.current = false;
      });
  }, [userId, service]);
}

function remembered(key: string): boolean {
  try {
    return localStorage.getItem(key) != null;
  } catch {
    return false;
  }
}

function remember(key: string): void {
  try {
    localStorage.setItem(key, "1");
  } catch {
    // Private mode: the merge simply runs again next time, which is harmless.
  }
}
