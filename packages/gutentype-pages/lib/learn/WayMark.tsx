import { Sym } from "@gutentype/ink";
import { type ReactNode } from "react";
import * as styles from "./Coach.module.less";
import { type Direction } from "./format.ts";

/** Which way something went: a shape, and always the words for it beside the shape. */
export function WayMark({
  direction,
  children,
}: {
  readonly direction: Direction;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <span className={styles.way} data-way={direction}>
      {direction === "same" ? (
        <span className={styles.dash} aria-hidden="true" />
      ) : (
        <Sym name={direction} />
      )}
      {children}
    </span>
  );
}
