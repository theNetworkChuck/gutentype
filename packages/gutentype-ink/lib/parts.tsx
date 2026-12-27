import { clsx } from "clsx";
import { type CSSProperties, type ReactNode } from "react";

/*
 * The kit's parts that take more than a class name. Everything else in styles/kit.less and styles/parts.less is used as
 * plain markup.
 */

/** A custom property for a bar's length, 0 to 1. */
export function fraction(value: number): CSSProperties {
  return { "--c": Math.min(Math.max(value, 0), 1) } as CSSProperties;
}

export type SymName =
  | "tick"
  | "dot"
  | "ring"
  | "half"
  | "square"
  | "left"
  | "right"
  | "up"
  | "down";

/** A drawn symbol. Always beside the word it stands for, so a screen reader skips it. */
export function Sym({ name }: { readonly name: SymName }): ReactNode {
  return <span className="gt-sym" data-sym={name} aria-hidden="true" />;
}

export function Heading({
  children,
  label,
  small = false,
  level: H = "h2",
}: {
  readonly children: ReactNode;
  readonly label?: ReactNode;
  readonly small?: boolean;
  readonly level?: "h2" | "h3";
}): ReactNode {
  return (
    <div className="gt-head">
      <H className={clsx("gt-h2", small && "gt-h2--sm")}>{children}</H>
      {label != null && <span className="gt-label">{label}</span>}
    </div>
  );
}

export function Readouts({
  children,
}: {
  readonly children: ReactNode;
}): ReactNode {
  return <ul className="gt-readouts">{children}</ul>;
}

export function Readout({
  id,
  name,
  value,
  change,
  large = false,
}: {
  readonly id?: string;
  readonly name: ReactNode;
  readonly value: ReactNode;
  /** How it moved since last time: already signed, for the triangle says which way and the sign says it again. */
  readonly change?: { readonly up: boolean; readonly text: ReactNode } | null;
  readonly large?: boolean;
}): ReactNode {
  return (
    <li id={id} className={clsx("gt-readout", large && "gt-readout--lg")}>
      <b>{value}</b>
      <small>{name}</small>
      {change != null && (
        <i>
          <Sym name={change.up ? "up" : "down"} />
          {change.text}
        </i>
      )}
    </li>
  );
}

export function TwoWay<T extends string>({
  label,
  options,
  value,
  onSelect,
}: {
  readonly label: string;
  readonly options: readonly (readonly [T, ReactNode])[];
  readonly value: T;
  readonly onSelect: (value: T) => void;
}): ReactNode {
  return (
    <div className="gt-seg" role="group" aria-label={label}>
      {options.map(([id, name]) => (
        <button
          key={id}
          type="button"
          aria-pressed={id === value}
          onClick={() => {
            onSelect(id);
          }}
        >
          {name}
        </button>
      ))}
    </div>
  );
}

/** The dark screen with a line of words over the text and one under it; the text area inside goes bare. */
export function TypingScreen({
  id,
  meta,
  foot,
  verse = false,
  miss = false,
  children,
}: {
  readonly id?: string;
  /** The two ends of the line above. */
  readonly meta?: readonly [ReactNode, ReactNode?];
  readonly foot?: ReactNode;
  readonly verse?: boolean;
  /** The last key was the wrong one (`Feedback.Failed`). */
  readonly miss?: boolean;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <div
      id={id}
      className={clsx("gt-screen gt-type", verse && "gt-type--verse")}
      data-gt-miss={miss ? "" : undefined}
    >
      {meta != null && (
        <p className="gt-type__meta">
          <span>{meta[0]}</span>
          {meta[1] != null && <span>{meta[1]}</span>}
        </p>
      )}
      {children}
      {foot}
    </div>
  );
}

/** What the marks mean, for the foot of a typing screen. */
export function TypingLegend(): ReactNode {
  return (
    <ul className="gt-type__foot" aria-label="Typing marks">
      <li>
        <span className="gt-swatch" aria-hidden="true">
          abc
        </span>
        to type
      </li>
      <li>
        <span className="gt-swatch gt-swatch--typed" aria-hidden="true">
          abc
        </span>
        typed
      </li>
      <li>
        <span className="gt-swatch gt-swatch--missed" aria-hidden="true">
          abc
        </span>
        typed after a miss
      </li>
      <li>
        <span className="gt-swatch gt-swatch--here" aria-hidden="true">
          a
        </span>
        cursor
      </li>
      <li>
        <span className="gt-swatch gt-swatch--wrong" aria-hidden="true">
          a
        </span>
        wrong key
      </li>
    </ul>
  );
}

export type Frame = "done" | "work" | "new";

/** A frame a chapter. Below 2 frames there is nothing to see, so a one-chapter book shows its own single frame. */
export function FilmStrip({
  frames,
  label,
}: {
  readonly frames: readonly Frame[];
  readonly label: string;
}): ReactNode {
  return (
    <div className="gt-strip" role="img" aria-label={label}>
      {frames.map((frame, i) => (
        <span
          key={i}
          className={clsx(
            "gt-fr",
            frame === "done" && "gt-fr--done",
            frame === "work" && "gt-fr--work",
          )}
        >
          {frame !== "done" && <span>{i + 1}</span>}
        </span>
      ))}
    </div>
  );
}
