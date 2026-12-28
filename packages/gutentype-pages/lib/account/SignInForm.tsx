import { GutentypePaths } from "@gutentype/content";
import { Heading } from "@gutentype/ink";
import { clsx } from "clsx";
import { useEffect, useId, useState } from "react";
import { Link } from "react-router";
import * as styles from "./account.module.less";
import {
  type AccountService,
  ageGate,
  consentSentence,
  googleSignInUrl,
  signInBody,
  signInErrorText,
} from "./signin.ts";

type Step =
  | { readonly type: "age"; readonly error: boolean }
  | { readonly type: "under13" }
  | { readonly type: "doors"; readonly birthYear: number };

/**
 * Signing in, in the order the ISA asks for: birth year first (ISC-57), under 13 continues without an account, then
 * the consent sentence (ISC-56) and exactly two doors (ISC-21), both shut until the sentence is accepted (ISC-63). The
 * email door is drawn only when the server can send mail (ISC-124).
 */
export function SignInForm({
  service,
  thisYear,
}: {
  readonly service: AccountService;
  readonly thisYear: number;
}) {
  const [step, setStep] = useState<Step>({ type: "age", error: false });
  const emailDoor = useEmailDoor(service);
  switch (step.type) {
    case "age":
      return (
        <BirthYearStep
          error={step.error}
          onSubmit={(value) => {
            const gate = ageGate(value, thisYear);
            setStep(
              gate === "ok"
                ? { type: "doors", birthYear: Number(value.trim()) }
                : gate === "under13"
                  ? { type: "under13" }
                  : { type: "age", error: true },
            );
          }}
        />
      );
    case "under13":
      return (
        <section className={clsx("gt-card", styles.card)}>
          <p className="gt-lead">
            Accounts are for people 13 and older. You can keep typing without
            one: your progress stays in this browser. If someone else signs in
            here later, the verses and days typed here go to their account.
          </p>
          <div className={styles.actions}>
            <Link className="gt-btn gt-btn--main" to={GutentypePaths.home}>
              Keep typing
            </Link>
          </div>
        </section>
      );
    case "doors":
      return (
        <Doors
          service={service}
          birthYear={step.birthYear}
          thisYear={thisYear}
          emailDoor={emailDoor}
        />
      );
  }
}

/** Asked while the person types a birth year. Until the server says it can send mail, and if it never does: false. */
function useEmailDoor(service: AccountService): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let mounted = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    async function check() {
      try {
        const value = await service.emailDoor();
        if (mounted) setOpen(value);
      } catch {
        // Retry a failed check once. A definite "no" is final.
        if (mounted && retry == null) retry = setTimeout(check, 1000);
      }
    }
    void check();
    return () => {
      mounted = false;
      clearTimeout(retry);
    };
  }, [service]);
  return open;
}

function BirthYearStep({
  error,
  onSubmit,
}: {
  readonly error: boolean;
  readonly onSubmit: (value: string) => void;
}) {
  const id = useId();
  const [value, setValue] = useState("");
  return (
    <section className={clsx("gt-card", styles.card)}>
      <Heading small={true}>Sign in</Heading>
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit(value);
        }}
      >
        <label className={clsx("gt-label", styles.label)} htmlFor={id}>
          Birth year
        </label>
        <input
          id={id}
          className={styles.input}
          type="text"
          inputMode="numeric"
          autoComplete="bday-year"
          maxLength={4}
          placeholder="YYYY"
          value={value}
          aria-invalid={error}
          onChange={(event) => {
            setValue(event.target.value);
          }}
        />
        <button className="gt-btn gt-btn--main" type="submit">
          Continue
        </button>
        {error && (
          <p className={clsx("gt-notice", styles.error)} role="alert">
            Enter the four-digit year you were born.
          </p>
        )}
      </form>
    </section>
  );
}

type Send =
  | { readonly type: "normal" }
  | { readonly type: "sending" }
  | { readonly type: "sent"; readonly to: string }
  | { readonly type: "error"; readonly message: string };

function Doors({
  service,
  birthYear,
  thisYear,
  emailDoor,
}: {
  readonly service: AccountService;
  readonly birthYear: number;
  readonly thisYear: number;
  readonly emailDoor: boolean;
}) {
  const consentId = useId();
  const emailId = useId();
  const [consent, setConsent] = useState(false);
  const [email, setEmail] = useState("");
  const [send, setSend] = useState<Send>({ type: "normal" });
  const canSend = consent && email.trim() !== "";
  return (
    <div className="gt-stack">
      <section className={clsx("gt-card gt-card--plain", styles.card)}>
        <p className="gt-notice">{consentSentence}</p>
        <label className={styles.check} htmlFor={consentId}>
          <input
            id={consentId}
            className={styles.checkbox}
            type="checkbox"
            checked={consent}
            onChange={(event) => {
              setConsent(event.target.checked);
            }}
          />
          <span>I agree</span>
        </label>
      </section>

      <section className={clsx("gt-card gt-card--plain", styles.card)}>
        <div className={styles.actions}>
          <button
            className="gt-btn gt-btn--main"
            type="button"
            disabled={!consent}
            onClick={() => {
              if (consent) {
                service.goTo(googleSignInUrl(birthYear, thisYear));
              }
            }}
          >
            Continue with Google
          </button>
        </div>
      </section>

      {emailDoor && (
        <section className={clsx("gt-card gt-card--plain", styles.card)}>
          {send.type === "sent" ? (
            <>
              <p className={styles.copy}>
                We sent a sign-in link to <strong>{send.to}</strong>. It works
                once and expires in 15 minutes. If the email does not arrive,
                try again later.
              </p>
              <div className={styles.actions}>
                <button
                  className="gt-btn"
                  type="button"
                  onClick={() => {
                    setSend({ type: "normal" });
                  }}
                >
                  Send another link
                </button>
              </div>
            </>
          ) : (
            <form
              className={styles.form}
              onSubmit={(event) => {
                event.preventDefault();
                if (!canSend || send.type === "sending") return;
                setSend({ type: "sending" });
                const to = email.trim();
                service
                  .registerEmail(signInBody(email, birthYear, thisYear))
                  .then(() => {
                    setSend({ type: "sent", to });
                  })
                  .catch((error: unknown) => {
                    setSend({ type: "error", message: signInErrorText(error) });
                  });
              }}
            >
              <label
                className={clsx("gt-label", styles.label)}
                htmlFor={emailId}
              >
                Email
              </label>
              <input
                id={emailId}
                className={styles.input}
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                }}
              />
              <button
                className="gt-btn gt-btn--main"
                type="submit"
                disabled={!canSend || send.type === "sending"}
              >
                {send.type === "sending"
                  ? "Sending the sign-in link…"
                  : "Email me a sign-in link"}
              </button>
              {send.type === "error" && (
                <p className={clsx("gt-notice", styles.error)} role="alert">
                  {send.message}
                </p>
              )}
              <p className={clsx("gt-hint", styles.note)}>
                The link works once and expires in 15 minutes.
              </p>
            </form>
          )}
        </section>
      )}
    </div>
  );
}
