import { accountOfPage } from "@gutentype/challenge";
import { GutentypePaths } from "@gutentype/content/lib/links.ts";
import {
  type KeysAccount,
  type KeysMissing,
  type KeysStore,
  keysStore,
  type KeysSyncResult,
  missingTotal,
  plausiblePace,
} from "@gutentype/engine";
import { Sym, type SymName } from "@gutentype/ink";
import {
  type ReactNode,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import { Link } from "react-router";
import { keysCopy, type KeysService, keysService } from "../account/keys.ts";
import * as styles from "./KeysLine.module.less";

export type KeysLineProps = {
  /** Null when signed out. Left out, it is the person the page was made for. */
  readonly account?: KeysAccount | null;
  readonly service?: Pick<KeysService, "open" | "agreed" | "agree" | "missing">;
  readonly store?: Pick<KeysStore, "subscribe" | "getSnapshot">;
};

/** Whether the keystrokes typed in Read are saved, always in view on Learn (ISC-204). */
export function KeysLine({
  account,
  service = keysService,
  store = keysStore,
}: KeysLineProps = {}): ReactNode {
  const [person] = useState(() =>
    account !== undefined ? account : accountOfPage(),
  );
  return person == null ? (
    <Line state="signed-out" sym="ring">
      <p>
        <b>Your keystrokes stay in this browser.</b> Signing in can keep them.{" "}
        <Link to={GutentypePaths.account}>Sign in</Link>
      </p>
    </Line>
  ) : (
    <SignedInLine person={person} service={service} store={store} />
  );
}

function SignedInLine({
  person,
  service,
  store,
}: {
  readonly person: KeysAccount;
  readonly service: NonNullable<KeysLineProps["service"]>;
  readonly store: NonNullable<KeysLineProps["store"]>;
}): ReactNode {
  const snapshot = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot,
  );
  /** Null while the record is being opened or sent. */
  const [result, setResult] = useState<KeysSyncResult | null>(null);
  const [missing, setMissing] = useState<KeysMissing | null>(null);
  useEffect(() => {
    let left = false;
    void service
      .open(person)
      .catch(() => "unavailable" as const)
      .then((result) => {
        if (!left) setResult(result);
      });
    return () => {
      left = true;
    };
  }, [person, service]);
  // Counted again whenever the record or what the account said changes.
  useEffect(() => {
    let left = false;
    service.missing(person.id).then(
      (missing) => {
        if (!left) setMissing(missing);
      },
      () => {
        if (!left) setResult("unavailable");
      },
    );
    return () => {
      left = true;
    };
  }, [person, service, snapshot, result]);

  const agree = async () => {
    setResult(null);
    setResult(
      await service.agree(person.id).catch(() => "unavailable" as const),
    );
  };

  if (result === "refused") {
    return (
      <Line state="moved" sym="square">
        <p>
          <b>Not saved from this page.</b> This browser is no longer signed in
          as the person the page was made for. Reload the page.
        </p>
      </Line>
    );
  }
  if (result == null || missing == null || snapshot.pending) {
    return (
      <Line state="checking" sym="dot">
        <p>Checking whether your keystrokes are saved.</p>
      </Line>
    );
  }
  if (!service.agreed(person.id)) {
    return (
      <Line state="ask" sym="ring">
        <p>
          <b>
            {snapshot.records.length > 0
              ? "Your keystrokes are only in this browser."
              : "Your keystrokes are not saved to your account yet."}
          </b>{" "}
          {keysCopy.ask}
        </p>
        <button
          type="button"
          className="gt-btn gt-btn--main"
          onClick={() => {
            void agree();
          }}
        >
          {keysCopy.agree}
        </button>
      </Line>
    );
  }

  const waiting = missing.unsent;
  // Only after a full sync is all the rest known to be with the account. A verse faster than a person types is never
  // taken by it, and one refused for good is already out of the records.
  const saved =
    result === "synced"
      ? Math.max(0, snapshot.records.filter(plausiblePace).length - waiting)
      : null;
  const state = waiting > 0 ? "waiting" : saved == null ? "unknown" : "saved";
  return (
    <Line
      state={state}
      sym={state === "saved" ? "tick" : state === "waiting" ? "half" : "square"}
    >
      <div>
        <p>
          {saved != null && (saved > 0 || waiting === 0) && (
            <>
              <b>Saved to your account</b> · {verses(saved)}.{" "}
            </>
          )}
          {waiting > 0 && (
            <>
              <b>{verses(waiting)} waiting</b> to be sent to your account.
            </>
          )}
          {state === "unknown" && (
            <>
              <b>Not checked.</b> Your account could not be reached, so it is
              not known whether all your keystrokes are saved.
            </>
          )}
        </p>
        {missing.clock > 0 && <p>{keysCopy.clock(missing)}</p>}
        {missingTotal(missing) > waiting &&
          keysCopy.notKept(missing).map((line) => <p key={line}>{line}</p>)}
      </div>
    </Line>
  );
}

const verses = (n: number) =>
  n === 1 ? "1 verse" : `${n.toLocaleString("en-US")} verses`;

function Line({
  state,
  sym,
  children,
}: {
  readonly state: string;
  readonly sym: SymName;
  readonly children: ReactNode;
}): ReactNode {
  return (
    // The score's readout points here by this id.
    <div
      id="keys"
      className={`gt-notice ${styles.line}`}
      data-gt="keys-line"
      data-state={state}
      role="status"
    >
      <Sym name={sym} />
      {children}
    </div>
  );
}
