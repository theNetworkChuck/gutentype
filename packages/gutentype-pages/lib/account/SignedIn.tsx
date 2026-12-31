import { goalCopy, type Leaving, useDays } from "@gutentype/challenge";
import { Pack } from "@gutentype/content";
import {
  drillStore,
  keptStore,
  type KeysMissing,
  missingTotal,
} from "@gutentype/engine";
import { Heading } from "@gutentype/ink";
import { IdbReadRows, readProgress } from "@gutentype/read";
import { type UserDetails } from "@keybr/pages-shared";
import { clsx } from "clsx";
import { useEffect, useRef, useState } from "react";
import * as styles from "./account.module.less";
import { keysAccount, keysCopy } from "./keys.ts";
import { NameBox } from "./NameBox.tsx";
import {
  type AccountService,
  consentSentence,
  forget,
  notDeleted,
  syncMarkKey,
} from "./signin.ts";

const logoutUrl = "/auth/logout";

/** After the account is deleted, when the browser did not let us erase its rows of Read. */
const versesLeft =
  "This browser did not let us remove its copy of the verses you typed. To remove it, clear this site's data in your browser's settings.";

/** The same of what Learn keeps in this browser only. */
const learnLeft =
  "This browser did not let us remove its copy of your drills and of what you chose to work on. To remove it, clear this site's data in your browser's settings.";

/** Takes the account's drills, its chosen mark and its goal out of this browser. Says what the browser kept. */
async function forgetLearn(userId: string): Promise<readonly string[]> {
  const done = await Promise.allSettled([
    drillStore.forget(userId),
    (async () => {
      keptStore.forget(userId);
    })(),
  ]);
  return done.some(({ status }) => status === "rejected") ? [learnLeft] : [];
}

/**
 * Signed in: who you are, your leaderboard name, sign out, delete the account (ISC-24), and the first syncs after
 * signing in. A person who agreed to the sentence before it named days and minutes reads it here, and sends no day until
 * they agree (ISC-131). One who agreed before it named keystrokes is asked about those, and sends none until then
 * (ISC-167).
 */
export function SignedIn({
  user,
  service,
}: {
  readonly user: UserDetails;
  readonly service: AccountService;
}) {
  useFirstSync(user.id, service);
  // Drills done signed out are the first account's to sign in, also when it never opens Learn before it signs out.
  useEffect(() => {
    void drillStore.load(user.id);
  }, [user.id]);
  const { unasked, moved, pending } = useDays(service.days);
  const [busy, setBusy] = useState(false);
  /** "refused": the server did not take this page's word for whose account to delete, and deleted nothing. */
  const [leaving, setLeaving] = useState<
    Leaving | "keys unsent" | "refused" | null
  >(null);
  /** Where to go once the person has read what the browser kept a copy of. */
  const [next, setNext] = useState<{
    readonly url: string;
    readonly kept: readonly string[];
  } | null>(null);
  /** The verses this browser has and the account does not, as last counted. */
  const [missing, setMissing] = useState<KeysMissing | null>(null);
  /** The days have left this browser, so staying signed in needs a new page. */
  const [daysLeft, setDaysLeft] = useState(false);
  const [keysAgreed, setKeysAgreed] = useFirstKeysSync(
    user,
    service,
    () => {
      setLeaving("moved");
    },
    setMissing,
  );

  const goOrSay = (
    left: Leaving,
    keysErased: boolean,
    url: string,
    said: readonly string[] = [],
  ) => {
    const kept = [...said];
    if (left === "erase again") kept.push(goalCopy.eraseAgain);
    if (!keysErased) kept.push(keysCopy.eraseAgain);
    if (kept.length > 0) setNext({ url, kept });
    else service.goTo(url);
  };
  /** The card can have stood there for long, and signing out ends whichever session the browser has by now. */
  const goOn = async (url: string) => {
    if (url === logoutUrl && (await service.names.get(user.id)) === "refused") {
      setNext(null);
      setLeaving("moved");
      return;
    }
    service.goTo(url);
  };
  const showMissing = (missing: KeysMissing) => {
    setMissing(missing);
    setLeaving("keys unsent");
  };
  /**
   * Nothing is erased while the account lacks some of it, unless the person chose that for the keystrokes (`keys`) or
   * for both. That choice covers the number of verses the page showed and no more. The keystrokes come first, because
   * `leave` erases the days.
   */
  const signOut = async (anyway?: "keys" | "both") => {
    setBusy(true);
    try {
      let shown = 0;
      if (anyway == null) {
        const settled = await service.keys.settle(user.id);
        if (settled === "refused") {
          setLeaving("moved");
          return;
        }
        if (settled !== "sent") {
          showMissing(settled);
          return;
        }
        setMissing(null);
      } else {
        shown = missing == null ? 0 : missingTotal(missing);
        const now = await service.keys.missing(user.id);
        if (missingTotal(now) > shown) {
          showMissing(now);
          return;
        }
      }
      const left = await service.days.leave({
        send: true,
        anyway: anyway === "both",
      });
      if (left === "left" || left === "erase again") {
        forget(syncMarkKey(user.id));
        const erased = await service.keys.erase(user.id, shown);
        if (typeof erased === "boolean") {
          await readProgress.leave(user.id);
          goOrSay(left, erased, logoutUrl, await forgetLearn(user.id));
        } else {
          setDaysLeft(true);
          showMissing(erased);
        }
      } else {
        setLeaving(left);
      }
    } finally {
      setBusy(false);
    }
  };
  const agreeToKeys = async () => {
    setKeysAgreed(true);
    if ((await service.keys.agree(user.id)) === "refused") {
      setLeaving("moved");
      return;
    }
    const now = await service.keys.missing(user.id);
    setMissing(now);
    // The account has them all, so the sign-out card has nothing left to ask.
    if (missingTotal(now) === 0) {
      if (daysLeft) service.goTo("/account");
      else setLeaving((card) => (card === "keys unsent" ? null : card));
    }
  };
  const deleteAccount = async () => {
    const lost = await service.keys.missing(user.id);
    const shown = missingTotal(lost);
    if (
      !service.confirm(
        "Delete your account and everything kept with it? This cannot be undone." +
          (shown > 0 ? ` ${keysCopy.deleted(lost)}` : ""),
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
    service.keys.forget(user.id);
    const left = await service.days.leave({ send: false });
    const versesErased = await readProgress.erase(user.id);
    const erased = await service.keys.erase(user.id, shown);
    const said = [
      ...(versesErased ? [] : [versesLeft]),
      ...(await forgetLearn(user.id)),
    ];
    if (typeof erased === "boolean") goOrSay(left, erased, "/", said);
    else setNext({ url: "/", kept: [keysCopy.leftBehind, ...said] });
  };

  if (next != null) {
    return (
      <section
        className={clsx("gt-card", styles.card)}
        data-gt="days-left-behind"
        role="alert"
      >
        {next.kept.map((text) => (
          <p key={text} className="gt-notice">
            {text}
          </p>
        ))}
        <div className={styles.actions}>
          <button
            className="gt-btn gt-btn--main"
            type="button"
            onClick={() => {
              void goOn(next.url);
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
          {keysAgreed === true && ` ${keysCopy.kept}`}
          {unasked == null && !pending && ` ${goalCopy.notKnown}`}
        </p>
        {missing != null && missing.clock > 0 && (
          <p className="gt-notice" data-gt="keys-clock">
            {keysCopy.clock(missing)}
          </p>
        )}
        {missing != null && missingTotal(missing) > missing.unsent && (
          <div className="gt-notice" data-gt="keys-not-kept">
            {keysCopy.notKept(missing).map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
        )}
        {leaving === "keys unsent" ||
        (leaving != null && leaving in goalCopy.unsent) ? (
          <div
            className="gt-stack"
            data-gt={leaving === "keys unsent" ? "keys-unsent" : "days-unsent"}
            role="alert"
          >
            {leaving === "keys unsent" && missing != null ? (
              <p className="gt-notice">
                {keysCopy.unsent(missing)}{" "}
                {keysCopy.ifYouSignOut(missing, keysAgreed !== false)}
              </p>
            ) : (
              <p className="gt-notice">
                {goalCopy.unsent[leaving as keyof typeof goalCopy.unsent]}{" "}
                {unasked === true
                  ? goalCopy.ifYouSignOutUnasked
                  : goalCopy.ifYouSignOut}
              </p>
            )}
            <div className={styles.actions}>
              <button
                className="gt-btn gt-btn--main"
                type="button"
                disabled={busy}
                onClick={() => {
                  if (daysLeft) service.goTo("/account");
                  else setLeaving(null);
                }}
              >
                {goalCopy.stay}
              </button>
              <button
                className={clsx("gt-btn", styles.danger)}
                type="button"
                disabled={busy}
                onClick={() => {
                  void signOut(leaving === "keys unsent" ? "keys" : "both");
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
                void signOut();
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
          {keysAgreed !== true && (
            <p className={styles.copy}>{keysCopy.askBoth}</p>
          )}
          <div className={styles.actions}>
            <button
              className="gt-btn gt-btn--main"
              type="button"
              onClick={() => {
                // The sentence above names both.
                void service.days.agree();
                void agreeToKeys();
              }}
            >
              {goalCopy.agree}
            </button>
          </div>
        </section>
      )}

      {unasked === false && keysAgreed === false && (
        <section
          className={clsx("gt-card", styles.card)}
          data-gt="keys-sentence"
        >
          <Heading small={true}>{keysCopy.askTitle}</Heading>
          <p className="gt-notice">{keysCopy.ask}</p>
          <p className={styles.copy}>{keysCopy.askNow}</p>
          <div className={styles.actions}>
            <button
              className="gt-btn gt-btn--main"
              type="button"
              onClick={() => {
                void agreeToKeys();
              }}
            >
              {keysCopy.agree}
            </button>
          </div>
        </section>
      )}

      {keysAgreed === true && (
        <NameBox
          userId={user.id}
          names={service.names}
          onRefused={() => {
            setLeaving("moved");
          }}
        />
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
    if (started.current) return;
    started.current = true;
    if (remembered(key)) {
      // A session that only ran out keeps its mark. What was typed since is this account's from here on.
      void new IdbReadRows(userId).read(Pack.BSB.id).catch(() => {});
      return;
    }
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

/**
 * Opens the keystroke record once as the page loads, and says whether this person has agreed to the sentence that names
 * keystrokes: null until it is known.
 */
function useFirstKeysSync(
  user: UserDetails,
  service: AccountService,
  onRefused: () => void,
  onCounted: (missing: KeysMissing) => void,
) {
  const state = useState<boolean | null>(null);
  const [, setAgreed] = state;
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    void service.keys.open(keysAccount(user)).then(async (result) => {
      if (result === "refused") {
        onRefused();
        return;
      }
      if (service.keys.agreed(user.id)) setAgreed(true);
      else if (result === "consent-required") setAgreed(false);
      onCounted(await service.keys.missing(user.id));
    });
    // Once a page, for the person the page was made for.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, service]);
  return state;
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
