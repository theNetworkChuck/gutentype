import { GutentypePaths } from "@gutentype/content";
import { nameMaximum } from "@gutentype/engine";
import { Sym } from "@gutentype/ink";
import { clsx } from "clsx";
import { useEffect, useId, useState } from "react";
import { Link } from "react-router";
import * as styles from "./account.module.less";
import { type Listing, type NameService } from "./name.ts";

const nameCopy = {
  label: "Your name on the leaderboard",
  use: "Use this name",
  public:
    "Everyone can see this name with your score and your place. Your email is never shown. Without a name you are ranked, but not listed.",
  /** For a score without a place: nothing is said of being ranked. */
  publicLater:
    "Once your score has a place, everyone can see this name with your score and your place. Your email is never shown.",
  notLoaded: "Your leaderboard name could not be loaded.",
  notSaved: "Your name could not be set. Try again.",
  notRemoved: "Your name could not be removed. Try again.",
} as const;

/** The name a person is listed under: typed by them, never filled in for them (ISC-166). */
export function NameBox({
  userId,
  names,
  onRefused,
}: {
  readonly userId: string;
  readonly names: NameService;
  /** This page's account is no longer the one signed in. */
  readonly onRefused: () => void;
}) {
  const id = useId();
  const [listing, setListing] = useState<Listing | "failed" | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  /** A name the server refused, in its words, or a request that failed, in ours. */
  const [error, setError] = useState<{
    readonly text: string;
    readonly refusal: boolean;
  } | null>(null);

  useEffect(() => {
    let current = true;
    void names.get(userId).then((answer) => {
      if (!current) return;
      if (answer === "refused") onRefused();
      else setListing(answer ?? "failed");
    });
    return () => {
      current = false;
    };
    // `onRefused` is made anew at each render of the page and is only called.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, names, attempt]);

  const save = async () => {
    const name = value.trim();
    if (busy || name === "" || listing == null || listing === "failed") return;
    setBusy(true);
    setError(null);
    const answer = await names.put(userId, name);
    setBusy(false);
    if (answer === "refused") {
      onRefused();
    } else if (answer == null) {
      setError({ text: nameCopy.notSaved, refusal: false });
    } else if ("reason" in answer) {
      setError({ text: answer.reason, refusal: true });
    } else {
      setListing({ ...listing, name: answer.name });
      setEditing(false);
    }
  };

  const remove = async () => {
    if (busy || listing == null || listing === "failed") return;
    setBusy(true);
    setError(null);
    const answer = await names.remove(userId);
    setBusy(false);
    if (answer === "refused") {
      onRefused();
    } else if (answer == null) {
      setError({ text: nameCopy.notRemoved, refusal: false });
    } else {
      setListing({ ...listing, name: null });
      setValue("");
    }
  };

  if (listing == null) return null;

  const notice = error != null && (
    <p
      id={`${id}-why`}
      className={clsx("gt-notice", styles.error)}
      role="alert"
    >
      {error.text}
    </p>
  );

  if (listing === "failed") {
    return (
      <section
        className={clsx("gt-card", styles.card)}
        data-gt="leaderboard-name"
      >
        <p className="gt-notice">{nameCopy.notLoaded}</p>
        <div className={styles.actions}>
          <button
            className="gt-btn"
            type="button"
            onClick={() => {
              setListing(null);
              setAttempt(attempt + 1);
            }}
          >
            Try again
          </button>
        </div>
      </section>
    );
  }

  if (listing.name != null && !editing) {
    return (
      <section
        className={clsx("gt-card", styles.card)}
        data-gt="leaderboard-name"
      >
        <p className="gt-lead" role="status">
          <Sym name="tick" />{" "}
          {listing.ranked ? (
            <>
              You are on the leaderboard as <strong>{listing.name}</strong>.
            </>
          ) : (
            <>
              Your leaderboard name is <strong>{listing.name}</strong>. You are
              listed once your score has a place.
            </>
          )}
        </p>
        {notice}
        <div className={styles.actions}>
          <Link className="gt-btn gt-btn--main" to={GutentypePaths.leaderboard}>
            See the leaderboard
          </Link>
          <button
            className="gt-btn"
            type="button"
            disabled={busy}
            onClick={() => {
              setValue(listing.name ?? "");
              setError(null);
              setEditing(true);
            }}
          >
            Change name
          </button>
          <button
            className="gt-btn"
            type="button"
            disabled={busy}
            onClick={() => {
              void remove();
            }}
          >
            Remove name
          </button>
        </div>
      </section>
    );
  }

  return (
    <section
      className={clsx("gt-card", styles.card)}
      data-gt="leaderboard-name"
    >
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <label className={clsx("gt-label", styles.label)} htmlFor={id}>
          {nameCopy.label}
        </label>
        <input
          id={id}
          className={styles.input}
          type="text"
          autoComplete="off"
          spellCheck={false}
          maxLength={nameMaximum}
          value={value}
          aria-invalid={error?.refusal === true}
          aria-describedby={error != null ? `${id}-why` : undefined}
          onChange={(event) => {
            setValue(event.target.value);
          }}
        />
        <button
          className="gt-btn gt-btn--main"
          type="submit"
          disabled={busy || value.trim() === ""}
        >
          {nameCopy.use}
        </button>
        {editing && (
          <button
            className="gt-btn"
            type="button"
            disabled={busy}
            onClick={() => {
              setError(null);
              setEditing(false);
            }}
          >
            Keep the old name
          </button>
        )}
      </form>
      {notice}
      <p className={styles.copy}>
        {listing.ranked ? nameCopy.public : nameCopy.publicLater}
      </p>
    </section>
  );
}
