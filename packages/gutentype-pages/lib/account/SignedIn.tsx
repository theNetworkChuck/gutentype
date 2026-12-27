import { goalCopy, useDays } from "@gutentype/challenge";
import { Heading } from "@gutentype/ink";
import { type UserDetails } from "@keybr/pages-shared";
import { clsx } from "clsx";
import { useEffect, useRef } from "react";
import * as styles from "./account.module.less";
import { type AccountService, consentSentence, syncMarkKey } from "./signin.ts";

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
  const { unasked } = useDays(service.days);
  return (
    <div className="gt-stack">
      <section className={clsx("gt-card", styles.card)}>
        <p className="gt-lead">
          Signed in as <strong>{user.email}</strong>.
        </p>
        <p className={styles.copy}>
          Your settings, lesson statistics
          {unasked
            ? " and reading progress"
            : ", reading progress and typing days"}{" "}
          are kept with your account, so they follow you to your other devices.
        </p>
        <div className={styles.actions}>
          <button
            className="gt-btn"
            type="button"
            onClick={() => {
              forget(syncMarkKey(user.id));
              void service.days.leave({ send: true }).finally(() => {
                service.goTo("/auth/logout");
              });
            }}
          >
            Sign out
          </button>
        </div>
      </section>

      {unasked && (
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
            onClick={() => {
              if (
                service.confirm(
                  "Delete your account and everything kept with it? This cannot be undone.",
                )
              ) {
                forget(syncMarkKey(user.id));
                service
                  .deleteAccount()
                  .then(async () => {
                    service.forgetDays(user.id);
                    await service.days.leave({ send: false });
                    service.goTo("/");
                  })
                  .catch(() => {
                    window.alert(
                      "The account could not be deleted. Try again.",
                    );
                  });
              }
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

function forget(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Nothing to forget.
  }
}
